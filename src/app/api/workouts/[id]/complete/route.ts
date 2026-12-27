import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dashboardCacheTag, workoutsListCacheTag } from "@/lib/constants";
import { completeWorkoutSchema } from "@/features/workouts/schemas";
import { resolveWorkoutEnd, trustedPast } from "@/features/workouts/workout-end";
import { celebratedRecords, syncPersonalRecords } from "@/lib/personal-record";
import { requireUserId, withApi } from "@/lib/api/route-handler";

async function sumWorkoutVolume(workoutId: string): Promise<number> {
  const sets = await prisma.set.findMany({
    where: {
      workoutExercise: { workoutId },
      isWarmup: false,
      isCompleted: true,
      weight: { not: null },
      reps: { not: null },
    },
    select: { weight: true, reps: true },
  });
  return sets.reduce((sum, s) => sum + Number(s.weight) * (s.reps ?? 0), 0);
}

export const POST = withApi(async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Bearer-token auth too — the Watch's "Workout beenden" hits this
  // directly (see WatchConnectivityPlugin) and needs to work without the
  // phone app open.
  const userId = await requireUserId();

  const { id } = await params;
  const { completedAt: requestedEnd } =
    completeWorkoutSchema.safeParse(await req.json().catch(() => ({}))).data ?? {};

  const workout = await prisma.workout.findFirst({
    where: { id, userId, completedAt: null },
  });

  if (!workout) {
    return NextResponse.json(
      { error: "Workout not found or already completed" },
      { status: 404 }
    );
  }

  // Compared with the last time this day was trained: push against push, not against legs.
  const previousWorkout =
    workout.planSessionId || workout.name
      ? await prisma.workout.findFirst({
          where: {
            userId,
            completedAt: { not: null },
            startedAt: { lt: workout.startedAt },
            OR: [
              ...(workout.planSessionId ? [{ planSessionId: workout.planSessionId }] : []),
              ...(workout.name ? [{ name: { equals: workout.name, mode: "insensitive" as const } }] : []),
            ],
          },
          orderBy: { startedAt: "desc" },
          select: { id: true },
        })
      : null;

  const previousVolume = previousWorkout
    ? await sumWorkoutVolume(previousWorkout.id)
    : 0;

  const lastSet = await prisma.set.findFirst({
    where: { workoutExercise: { workoutId: id }, isCompleted: true, completedAt: { not: null } },
    orderBy: { completedAt: "desc" },
    select: { completedAt: true },
  });
  const end = resolveWorkoutEnd(
    workout.startedAt,
    lastSet?.completedAt ?? null,
    trustedPast(requestedEnd) ?? new Date()
  );
  const durationSeconds = Math.round((end.getTime() - workout.startedAt.getTime()) / 1000);

  const updated = await prisma.workout.update({
    where: { id },
    data: {
      completedAt: end,
      durationSeconds,
    },
  });

  // Mark working sets as completed so history/volume/PRs match "Finish workout" UX.
  await prisma.set.updateMany({
    where: {
      isWarmup: false,
      reps: { gt: 0 },
      isCompleted: false,
      workoutExercise: { workoutId: id },
    },
    data: {
      isCompleted: true,
      completedAt: end,
    },
  });

  const exercises = await prisma.workoutExercise.findMany({
    where: { workoutId: id, sets: { some: { isWarmup: false, weight: { gt: 0 }, reps: { gt: 0 } } } },
    select: { exerciseId: true, exercise: { select: { name: true } } },
    distinct: ["exerciseId"],
  });
  // Every record of this workout, the best one per exercise (a ramp can set several).
  const perExercise = await Promise.all(
    exercises.map(async ({ exerciseId, exercise }) => {
      const best = celebratedRecords(await syncPersonalRecords(userId, exerciseId), id).at(-1);
      return best ? [{ exerciseName: exercise.name, ...best }] : [];
    })
  );
  const records = perExercise.flat().sort((a, b) => b.estimated1RM - a.estimated1RM);

  const currentVolume = await sumWorkoutVolume(id);

  const volumeDelta = currentVolume - previousVolume;
  const volumeDeltaPct =
    previousVolume > 0 ? (volumeDelta / previousVolume) * 100 : null;

  revalidateTag(dashboardCacheTag(userId), { expire: 0 });
  revalidateTag(workoutsListCacheTag(userId), { expire: 0 });

  return NextResponse.json({
    data: updated,
    comparison: {
      hasPrevious: !!previousWorkout,
      previousVolume,
      currentVolume,
      volumeDelta,
      volumeDeltaPct,
    },
    newPersonalRecords: records.length,
    records: records.map(({ exerciseName, weight, reps }) => ({ exerciseName, weight, reps })),
  });
});
