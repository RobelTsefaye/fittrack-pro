import { prisma } from "@/lib/prisma";
import { HISTORY_SESSIONS, type ExerciseHistory } from "./previous-logs-types";

type Row = {
  exerciseId: string;
  workoutId: string;
  startedAt: Date;
  setNumber: number;
  weight: number;
  reps: number;
  rpe: number | null;
};

/**
 * The last sessions of each exercise with their working sets (reps filled, weight
 * filled or bodyweight), newest first. "Newest" is `startedAt`, not `completedAt`:
 * people sometimes press finish days later. Sessions with only empty or warm-up
 * sets don't count.
 */
export async function getExerciseHistory(
  userId: string,
  { exerciseIds, exceptWorkoutId }: { exerciseIds?: string[]; exceptWorkoutId?: string } = {}
): Promise<ExerciseHistory> {
  if (exerciseIds?.length === 0) return {};
  const all = exerciseIds == null;
  const rows = await prisma.$queryRaw<Row[]>`
    WITH logged AS (
      SELECT we."exerciseId", w.id AS "workoutId", w."startedAt", we."order",
        s."setNumber", COALESCE(s.weight, 0)::float AS weight, s.reps, s.rpe::float AS rpe,
        DENSE_RANK() OVER (PARTITION BY we."exerciseId" ORDER BY w."startedAt" DESC, w.id) AS rank
      FROM "sets" s
      JOIN "workout_exercises" we ON we.id = s."workoutExerciseId"
      JOIN "workouts" w ON w.id = we."workoutId"
      JOIN "exercises" e ON e.id = we."exerciseId"
      WHERE w."userId" = ${userId}
        AND w."completedAt" IS NOT NULL
        AND w.id <> ${exceptWorkoutId ?? ""}
        AND (${all} OR we."exerciseId" = ANY(${exerciseIds ?? []}))
        AND s."isWarmup" = false
        AND s.reps > 0
        AND (s.weight IS NOT NULL OR e.equipment = 'BODYWEIGHT')
    )
    SELECT "exerciseId", "workoutId", "startedAt", "setNumber", weight, reps, rpe
    FROM logged
    WHERE rank <= ${HISTORY_SESSIONS}
    ORDER BY "exerciseId", rank, "order", "setNumber"
  `;

  const history: ExerciseHistory = {};
  let workoutId: string | null = null;
  for (const row of rows) {
    const sessions = (history[row.exerciseId] ??= []);
    if (sessions.length === 0 || row.workoutId !== workoutId) {
      sessions.push({ date: row.startedAt.toISOString(), sets: [] });
      workoutId = row.workoutId;
    }
    sessions.at(-1)!.sets.push({ setNumber: row.setNumber, weight: row.weight, reps: row.reps, rpe: row.rpe });
  }
  return history;
}
