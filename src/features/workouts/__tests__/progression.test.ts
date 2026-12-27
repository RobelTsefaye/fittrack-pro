import { describe, expect, it } from "vitest";
import { adaptToToday, inferRepRange, planExercise, weightStep, type TodaySet } from "../progression";
import type { ExerciseHistorySession } from "../previous-logs-types";

const NOW = new Date("2026-12-27T17:00:00Z");
type S = [weight: number, reps: number, rpe?: number];
const session = (daysAgo: number, ...sets: S[]): ExerciseHistorySession => ({
  date: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(),
  sets: sets.map(([weight, reps, rpe], i) => ({ setNumber: i + 1, weight, reps, rpe: rpe ?? null })),
});
const plan = (
  sessions: ExerciseHistorySession[],
  range: { min: number; max: number } | null = { min: 6, max: 8 },
  equipment = "BARBELL"
) => planExercise({ sessions, range, equipment, weightUnit: "KG", now: NOW });
const values = (p: ReturnType<typeof plan>) => p!.sets.map((s) => [s.weight, s.reps]);

describe("planExercise", () => {
  it("adds weight and restarts at the bottom once every set reached the top", () => {
    const p = plan([session(3, [100, 8], [100, 8], [100, 8])]);
    expect(values(p)).toEqual([[102.5, 6], [102.5, 6], [102.5, 6]]);
    expect(p!.reason).toEqual({ key: "increase", weight: 102.5 });
  });

  it("otherwise keeps the weight and asks for one more rep per set", () => {
    const p = plan([session(3, [100, 8], [100, 7], [100, 4])]);
    expect(values(p)).toEqual([[100, 8], [100, 8], [100, 5]]);
    expect(p!.reason).toEqual({ key: "oneMoreRep" });
  });

  it("wants extra reps before a jump of more than ten percent", () => {
    const range = { min: 10, max: 12 };
    const p = plan([session(3, [10, 12], [10, 12])], range, "DUMBBELL");
    expect(values(p)).toEqual([[10, 13], [10, 13]]);
    expect(p!.reason).toEqual({ key: "bigStep", weight: 12, reps: 14 });
    expect(values(plan([session(3, [10, 14], [10, 14])], range, "DUMBBELL"))).toEqual([[12, 10], [12, 10]]);
  });

  it("takes two steps when it was easy, or back to a known weight", () => {
    expect(plan([session(3, [100, 8, 7], [100, 8, 7])])!.reason).toEqual({ key: "increaseFast", weight: 105 });
    expect(plan([session(3, [100, 8, 9], [100, 8, 9])])!.reason).toEqual({ key: "increase", weight: 102.5 });
    expect(plan([session(3, [90, 8]), session(7, [100, 6])])!.reason).toEqual({ key: "increaseFast", weight: 95 });
  });

  it("goes down after three sessions in a row without progress", () => {
    const stuck = [3, 6, 9, 12].map((d) => session(d, [100, 7], [100, 6], [100, 6]));
    const p = plan(stuck);
    expect(values(p)).toEqual([[90, 8], [90, 8], [90, 8]]);
    expect(p!.reason).toEqual({ key: "reset", count: 3 });
    expect(plan(stuck.slice(0, 3))!.reason).toEqual({ key: "oneMoreRep" });
  });

  it("does not raise the weight after a session that was cut short", () => {
    const p = plan([session(3, [100, 8]), session(6, [100, 7], [100, 7], [100, 6])]);
    expect(values(p)).toEqual([[100, 8]]);
    expect(p!.reason).toBeNull();
  });

  it("repeats after two weeks off and starts lighter after four", () => {
    const last: S[] = [[100, 8], [100, 8]];
    expect(plan([session(16, ...last)])).toMatchObject({ reason: { key: "repeat", days: 16 } });
    expect(values(plan([session(16, ...last)]))).toEqual([[100, 8], [100, 8]]);
    expect(values(plan([session(30, ...last)]))).toEqual([[90, 8], [90, 8]]);
    expect(values(plan([session(70, ...last)]))).toEqual([[80, 8], [80, 8]]);
  });

  it("lets back-off sets catch up without passing the heaviest set", () => {
    expect(values(plan([session(3, [100, 6], [99, 8])]))).toEqual([[100, 7], [100, 6]]);
  });

  it("asks bodyweight work for reps, and for load only when the plan has a range", () => {
    expect(values(plan([session(3, [0, 12], [0, 10])], null, "BODYWEIGHT"))).toEqual([[0, 13], [0, 11]]);
    expect(values(plan([session(3, [0, 8], [0, 8])], { min: 6, max: 8 }, "BODYWEIGHT"))).toEqual([[2.5, 6], [2.5, 6]]);
  });

  it("works without a plan range and without history", () => {
    expect(plan([])).toBeNull();
    expect(plan([{ date: NOW.toISOString(), sets: [{ setNumber: 1, weight: null, reps: 8, rpe: null }] }])).toBeNull();
    expect(plan([session(3, [100, 5], [100, 5], [100, 5])], null)!.reason).toEqual({ key: "oneMoreRep" });
    expect(plan([session(3, [100, 6], [100, 6], [100, 6])], null)!.reason).toEqual({ key: "increase", weight: 102.5 });
  });
});

describe("helpers", () => {
  it("learns the weight step from the weights that were used", () => {
    expect(weightStep("BARBELL", "KG")).toBe(2.5);
    expect(weightStep("DUMBBELL", "KG", [20, 22])).toBe(2);
    expect(weightStep("DUMBBELL", "KG", [22.5, 25])).toBe(2.5);
    expect(weightStep("MACHINE", "KG", [35, 40, 45])).toBe(5);
    expect(weightStep("MACHINE", "KG", [35, 40])).toBe(2.5);
    expect(weightStep("BARBELL", "KG", [61.25])).toBe(1.25);
    expect(weightStep("BARBELL", "LB", [135, 140])).toBe(5);
  });

  it("infers a rep range from the reps trained so far", () => {
    const sets = (...reps: number[]) => reps.map((r) => ({ weight: 50, reps: r, rpe: null }));
    expect(inferRepRange([sets(5, 5, 5)])).toEqual({ min: 4, max: 6 });
    expect(inferRepRange([sets(8, 8, 7)])).toEqual({ min: 6, max: 10 });
    expect(inferRepRange([sets(12, 12, 11)])).toEqual({ min: 10, max: 15 });
    expect(inferRepRange([sets(20)])).toEqual({ min: 15, max: 25 });
  });
});

describe("adaptToToday", () => {
  const open: TodaySet = { weight: null, reps: null, rpe: null, isCompleted: false };
  const done = (weight: number, reps: number, rpe: number | null = null): TodaySet => ({ weight, reps, rpe, isCompleted: true });
  const base = plan([session(3, [100, 8], [100, 8], [100, 8])])!; // 102.5 × 6
  const adapt = (p: typeof base | null, ...today: TodaySet[]) => adaptToToday(p, today, { step: 2.5 });
  const list = (r: ReturnType<typeof adapt>) => r.sets.map((s) => [s.setIndex, s.weight, s.reps]);

  it("follows the plan, also for more sets than last time", () => {
    const r = adapt(base, done(102.5, 6), open, open, open);
    expect(list(r)).toEqual([[1, 102.5, 6], [2, 102.5, 6], [3, 102.5, 6]]);
    expect(r.reason).toEqual({ key: "increase", weight: 102.5 });
  });

  it("carries over a weight that was chosen by hand", () => {
    expect(list(adapt(base, done(100, 8), open))).toEqual([[1, 100, 8]]);
  });

  it("gets lighter after a missed set and heavier after a very easy one", () => {
    const missed = adapt(base, done(102.5, 3), open);
    expect(list(missed)).toEqual([[1, 90, 7]]);
    expect(missed.reason).toEqual({ key: "todayLighter" });
    const easy = adapt(base, done(102.5, 11), open);
    expect(list(easy)).toEqual([[1, 105, 6]]);
    expect(easy.reason).toEqual({ key: "todayHeavier" });
    expect(adapt(base, done(102.5, 11, 10), open).reason).toEqual({ key: "increase", weight: 102.5 });
  });

  it("keeps the distance of back-off sets", () => {
    const p = plan([session(3, [100, 6], [80, 7])])!; // 100 × 7, 80 × 8
    expect(list(adapt(p, done(90, 8), open))).toEqual([[1, 72.5, 8]]);
  });

  it("repeats today's first set when there is no history", () => {
    expect(list(adapt(null, open, open))).toEqual([]);
    expect(list(adapt(null, done(40, 10), open))).toEqual([[1, 40, 10]]);
  });

  it("says nothing once every set is done", () => {
    expect(adapt(base, done(102.5, 6))).toEqual({ sets: [], reason: null });
  });
});
