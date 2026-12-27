import { describe, expect, it } from "vitest";
import { buildWarmupRamp } from "../warmup";
import { sortSetsForDisplay } from "../set-sort";
import { shouldRestAfterExercise, supersetMembers } from "../superset-utils";
import type { WorkoutData, WorkoutExerciseData } from "../workout-types";

describe("buildWarmupRamp", () => {
  it("builds a 50/70/85% ramp rounded to the plate increment", () => {
    expect(buildWarmupRamp(100, "KG")).toEqual([
      { weight: 50, reps: 8 },
      { weight: 70, reps: 5 },
      { weight: 85, reps: 3 },
    ]);
    expect(buildWarmupRamp(225, "LB").map((s) => s.weight)).toEqual([115, 160, 190]);
  });

  it("drops steps that round to the same weight and ignores invalid targets", () => {
    expect(buildWarmupRamp(2, "KG")).toEqual([]);
    expect(buildWarmupRamp(6, "KG")).toEqual([{ weight: 2.5, reps: 8 }, { weight: 5, reps: 5 }]);
    expect(buildWarmupRamp(0, "KG")).toEqual([]);
    expect(buildWarmupRamp(Number.NaN, "KG")).toEqual([]);
  });

  it("starts with the empty bar at the lightest", () => {
    expect(buildWarmupRamp(30, "KG", "BARBELL")).toEqual([{ weight: 20, reps: 8 }, { weight: 25, reps: 3 }]);
    expect(buildWarmupRamp(20, "KG", "BARBELL")).toEqual([]);
  });
});

describe("sortSetsForDisplay", () => {
  it("puts warmups first, then orders by set number", () => {
    const sets = [
      { setNumber: 2, isWarmup: false },
      { setNumber: 3, isWarmup: true },
      { setNumber: 1, isWarmup: false },
    ];
    expect(sortSetsForDisplay(sets).map((s) => s.setNumber)).toEqual([3, 1, 2]);
    expect(sets[0]!.setNumber).toBe(2); // input untouched
  });
});

describe("supersets", () => {
  const we = (id: string, order: number, supersetGroup: number | null) =>
    ({ id, order, supersetGroup }) as WorkoutExerciseData;
  const workout = {
    workoutExercises: [we("c", 3, 1), we("a", 1, null), we("b", 2, 1)],
  } as WorkoutData;

  it("lists group members in workout order", () => {
    expect(supersetMembers(workout, 1).map((m) => m.id)).toEqual(["b", "c"]);
  });

  it("only rests after the last exercise of a superset", () => {
    expect(shouldRestAfterExercise(workout, "a")).toBe(true);
    expect(shouldRestAfterExercise(workout, "b")).toBe(false);
    expect(shouldRestAfterExercise(workout, "c")).toBe(true);
    expect(shouldRestAfterExercise(workout, "missing")).toBe(true);
  });
});

describe("summarizeWorkout", () => {
  it("counts working sets, volume and finished exercises (ignoring warmups)", async () => {
    const { summarizeWorkout } = await import("../workout-progress");
    const set = (isCompleted: boolean, weight: number | null, reps: number | null, isWarmup = false) =>
      ({ isCompleted, weight, reps, isWarmup }) as WorkoutExerciseData["sets"][number];
    const p = summarizeWorkout({
      workoutExercises: [
        { sets: [set(true, 40, 8, true), set(true, 100, 5), set(true, 100, 5)] },
        { sets: [set(true, 20, 10), set(false, null, null)] },
        { sets: [] },
      ] as WorkoutExerciseData[],
    });
    expect(p).toEqual({
      completedSets: 3,
      totalSets: 4,
      volume: 1200,
      exercisesDone: 1,
      exerciseCount: 3,
      ratio: 0.75,
    });
    expect(summarizeWorkout({ workoutExercises: [] }).ratio).toBe(0);
  });
});
