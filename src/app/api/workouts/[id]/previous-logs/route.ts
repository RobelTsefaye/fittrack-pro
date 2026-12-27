import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { coachExercise } from "@/features/workouts/coaching";
import { getExerciseHistory } from "@/features/workouts/exercise-history";
import type { PreviousLogEntry } from "@/features/workouts/previous-logs-types";
import type { ProgressionSuggestion } from "@/features/workouts/progression";
import { requireUserId, withApi } from "@/lib/api/route-handler";

export type { PreviousSetEntry, PreviousLogEntry } from "@/features/workouts/previous-logs-types";

/**
 * What came before, for each exercise of this workout:
 * - `data`: the working sets of the latest other session (kept for older app builds)
 * - `history`: the last sessions, newest first — the client runs the trainer on them
 * - `suggestions`: the trainer's answer per workout exercise id for the sets that are
 *   still open, for the Watch, which talks to the API without the web app
 */
export const GET = withApi(async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await requireUserId();

  const { id: workoutId } = await params;

  const [workout, settings] = await Promise.all([
    prisma.workout.findFirst({
      where: { id: workoutId, userId },
      select: {
        startedAt: true,
        workoutExercises: {
          select: {
            id: true,
            exerciseId: true,
            repMin: true,
            repMax: true,
            exercise: { select: { equipment: true } },
            sets: true,
          },
        },
      },
    }),
    prisma.userSettings.findUnique({ where: { userId }, select: { weightUnit: true } }),
  ]);

  if (!workout) {
    return NextResponse.json({ error: "Workout not found" }, { status: 404 });
  }

  const exerciseIds = [...new Set(workout.workoutExercises.map((we) => we.exerciseId))];
  const history = await getExerciseHistory(userId, { exerciseIds, exceptWorkoutId: workoutId });

  const data: Record<string, PreviousLogEntry> = Object.fromEntries(
    exerciseIds.map((id) => [id, history[id]?.[0]?.sets ?? null])
  );
  const suggestions: Record<string, ProgressionSuggestion[]> = Object.fromEntries(
    workout.workoutExercises.map((we) => [
      we.id,
      coachExercise(
        { ...we, sets: we.sets.map((s) => ({ ...s, completedAt: s.completedAt?.toISOString() ?? null })) },
        history[we.exerciseId],
        settings?.weightUnit ?? "KG",
        workout.startedAt.toISOString()
      ).suggestions,
    ])
  );

  return NextResponse.json({ data, history, suggestions });
});
