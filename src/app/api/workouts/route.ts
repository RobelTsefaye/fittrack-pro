import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createWorkoutSchema } from "@/features/workouts/schemas";
import {
  getCachedWorkoutsListPage,
  getWorkoutsListUncached,
} from "@/features/workouts/workouts-list-data";
import { closeForgottenWorkouts, removeUnusedStarts } from "@/features/workouts/housekeeping";
import { trustedPast } from "@/features/workouts/workout-end";
import { revalidateTag } from "next/cache";
import { dashboardCacheTag, workoutsListCacheTag } from "@/lib/constants";
import { readJsonBody, requireUserId, withApi } from "@/lib/api/route-handler";

export const GET = withApi(async function GET(req: NextRequest) {
  const userId = await requireUserId();

  const { searchParams } = req.nextUrl;
  // Clamp pagination so malformed input (NaN, negative, or an absurdly large
  // limit) can't reach the query layer and either 500 or fetch an unbounded
  // result set.
  const rawPage = parseInt(searchParams.get("page") ?? "1", 10);
  const rawLimit = parseInt(searchParams.get("limit") ?? "20", 10);
  const page = Number.isFinite(rawPage) ? Math.max(rawPage, 1) : 1;
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 20;
  const statusParam = searchParams.get("status");
  const statusFilter: "active" | "completed" | null =
    statusParam === "active" || statusParam === "completed" ? statusParam : null;

  const useCache = page === 1 && limit === 50 && statusFilter === null;

  if (useCache) {
    const { items, total } = await getCachedWorkoutsListPage(userId);
    return NextResponse.json({
      data: items,
      meta: { page: 1, limit: 50, total },
    });
  }

  const { items, total } = await getWorkoutsListUncached(
    userId,
    page,
    limit,
    statusFilter
  );

  return NextResponse.json({
    data: items,
    meta: { page, limit, total },
  });
});

export const POST = withApi(async function POST(req: NextRequest) {
  const userId = await requireUserId();

  const body = await readJsonBody(req);
  const parsed = createWorkoutSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 }
    );
  }

  if (parsed.data.resume) await closeForgottenWorkouts(userId);

  // Only link the workout to a plan session if it's actually the
  // requesting user's own — used by the offline plan-session-start queue
  // replay (flush-workout-queue.ts) to restore the link an online start
  // would set directly; never trust a client-supplied id blindly.
  let planSessionId: string | null = null;
  if (parsed.data.planSessionId) {
    const planSession = await prisma.planSession.findUnique({
      where: { id: parsed.data.planSessionId },
      select: { plan: { select: { userId: true } } },
    });
    if (planSession?.plan.userId === userId) {
      planSessionId = parsed.data.planSessionId;
    }
  }

  const replayedStart = trustedPast(parsed.data.startedAt);
  const name = parsed.data.name || null;
  if (replayedStart) await removeUnusedStarts(userId, { planSessionId, name, startedAt: replayedStart });

  const workout = await prisma.workout.create({
    data: {
      userId,
      name,
      startedAt: replayedStart ?? new Date(),
      planSessionId,
    },
    include: {
      workoutExercises: {
        include: {
          exercise: { select: { id: true, name: true, muscleGroup: true } },
          sets: true,
        },
      },
    },
  });

  revalidateTag(dashboardCacheTag(userId), { expire: 0 });
  revalidateTag(workoutsListCacheTag(userId), { expire: 0 });

  return NextResponse.json({ data: workout }, { status: 201 });
});
