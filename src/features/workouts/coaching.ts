import type { ExerciseHistory, ExerciseHistorySession } from "./previous-logs-types";
import {
  adaptToToday,
  planExercise,
  weightStep,
  type CoachReason,
  type ProgressionSuggestion,
  type RepRange,
  type WeightUnit,
} from "./progression";
import { sortSetsForDisplay } from "./set-sort";
import type { WorkoutData, WorkoutExerciseData } from "./workout-types";

export type ExerciseCoaching = {
  suggestions: ProgressionSuggestion[];
  reason: CoachReason | null;
  /** The jump of the +/- buttons. */
  step: number;
};

type CoachedExercise = Pick<WorkoutExerciseData, "exerciseId" | "repMin" | "repMax" | "sets"> & {
  exercise: { equipment: string };
};

const planRange = (we: Pick<WorkoutExerciseData, "repMin" | "repMax">): RepRange | null =>
  we.repMin != null && we.repMax != null ? { min: we.repMin, max: we.repMax } : null;

/** What the trainer says about one exercise of a running workout. */
export function coachExercise(
  we: CoachedExercise,
  history: ExerciseHistorySession[] | undefined,
  weightUnit: WeightUnit,
  startedAt: string
): ExerciseCoaching {
  const plan = planExercise({
    sessions: history ?? [],
    range: planRange(we),
    equipment: we.exercise.equipment,
    weightUnit,
    now: new Date(startedAt),
  });
  const working = sortSetsForDisplay(we.sets).filter((s) => !s.isWarmup);
  const step =
    plan?.step ?? weightStep(we.exercise.equipment, weightUnit, working.map((s) => s.weight ?? 0));
  const { sets, reason } = adaptToToday(plan, working, { range: planRange(we), step });
  return { suggestions: sets, reason, step };
}

/** The finished working sets of a workout as the newest history entry per exercise. */
export function workoutAsHistory(workout: WorkoutData): ExerciseHistory {
  const out: ExerciseHistory = {};
  for (const we of workout.workoutExercises) {
    const sets = sortSetsForDisplay(we.sets)
      .filter((s) => !s.isWarmup && (s.reps ?? 0) > 0)
      .filter((s) => s.weight != null || we.exercise.equipment === "BODYWEIGHT")
      .map((s) => ({ setNumber: s.setNumber, weight: s.weight ?? 0, reps: s.reps, rpe: s.rpe }));
    if (sets.length === 0) continue;
    const entry = out[we.exerciseId]?.[0];
    if (entry) entry.sets.push(...sets);
    else out[we.exerciseId] = [{ date: workout.startedAt, sets }];
  }
  return out;
}

export type NextTimeItem = { exerciseId: string; name: string; weight: number; reps: number };

/** After finishing: the exercises that get heavier next time. */
export function nextTimeIncreases(
  workout: WorkoutData,
  history: ExerciseHistory,
  weightUnit: WeightUnit
): NextTimeItem[] {
  const today = workoutAsHistory(workout);
  const seen = new Set<string>();
  const items: NextTimeItem[] = [];
  for (const we of [...workout.workoutExercises].sort((a, b) => a.order - b.order)) {
    const session = today[we.exerciseId]?.[0];
    if (!session || seen.has(we.exerciseId)) continue;
    seen.add(we.exerciseId);
    const plan = planExercise({
      sessions: [session, ...(history[we.exerciseId] ?? [])],
      range: planRange(we),
      equipment: we.exercise.equipment,
      weightUnit,
      now: new Date(workout.startedAt),
    });
    const heaviest = plan?.sets.reduce((a, b) => (b.weight > a.weight ? b : a));
    if (heaviest?.kind === "increase") {
      items.push({ exerciseId: we.exerciseId, name: we.exercise.name, weight: heaviest.weight, reps: heaviest.reps });
    }
  }
  return items;
}
