import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { dashboardCacheTag, workoutsListCacheTag } from "@/lib/constants";
import { startPlanSessionSchema } from "@/features/workouts/schemas";
import { closeForgottenWorkouts } from "@/features/workouts/housekeeping";
import { trustedPast } from "@/features/workouts/workout-end";
import { requireUserId, withApi } from "@/lib/api/route-handler";

/**
 * Starts a plan day. The body is optional:
 * - `resume` (a tap in the app): first closes forgotten sessions, and returns the open
 *   workout of this day instead of starting it twice.
 * - `startedAt` (replay of a session the Watch started offline): the real start.
 * The replay must never get `resume`: it maps its own sets onto a fresh workout.
 */
export const POST = withApi(async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const userId = await requireUserId();

  const { sessionId } = await params;
  const options = startPlanSessionSchema.safeParse(await req.json().catch(() => ({}))).data ?? {};

  const planSession = await prisma.planSession.findFirst({
    where: { id: sessionId, plan: { userId } },
    include: {
      exercises: {
        orderBy: { order: "asc" },
      },
    },
  });

  if (!planSession) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  if (options.resume) {
    await closeForgottenWorkouts(userId);
    const open = await prisma.workout.findFirst({
      where: { userId, completedAt: null, planSessionId: planSession.id },
      orderBy: { startedAt: "desc" },
      select: { id: true },
    });
    if (open) {
      revalidateTag(workoutsListCacheTag(userId), { expire: 0 });
      return NextResponse.json({ data: { id: open.id } });
    }
  }

  const workout = await prisma.workout.create({
    data: {
      userId,
      name: planSession.name,
      planSessionId: planSession.id,
      startedAt: trustedPast(options.startedAt) ?? new Date(),
      workoutExercises: {
        create: planSession.exercises.map((pse) => ({
          exerciseId: pse.exerciseId,
          order: pse.order,
          repMin: pse.repMin,
          repMax: pse.repMax,
          restSeconds: pse.restSeconds,
          sets: { create: Array.from({ length: pse.targetSets }, (_, i) => ({ setNumber: i + 1 })) },
        })),
      },
    },
    select: { id: true },
  });

  revalidateTag(dashboardCacheTag(userId), { expire: 0 });
  revalidateTag(workoutsListCacheTag(userId), { expire: 0 });
  return NextResponse.json({ data: { id: workout.id } }, { status: 201 });
});
