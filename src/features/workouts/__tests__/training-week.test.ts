import { describe, expect, it } from "vitest";
import { trainingWeek } from "../training-week";

const w = (id: string, start: Date, sets = 3, minutes = 60, done = true) => ({
  id,
  name: "Push",
  startedAt: start.toISOString(),
  completedAt: done ? start.toISOString() : null,
  durationSeconds: minutes * 60,
  workoutExercises: [{ sets: Array.from({ length: sets }) }],
});

// Sunday, 27 December 2026.
const now = new Date(2026, 11, 27, 12);

describe("trainingWeek", () => {
  it("puts sessions on their weekday, Monday first, and sums them up", () => {
    const week = trainingWeek(
      [w("sat", new Date(2026, 11, 26, 18), 15, 62), w("mon", new Date(2026, 11, 21, 18), 12, 70)],
      now,
    );
    expect(week.sessions.map((s) => s.id)).toEqual(["mon", "sat"]);
    expect(week.days.map((d) => d.workout?.id ?? null)).toEqual(["mon", null, null, null, null, "sat", null]);
    expect(week.sets).toBe(27);
    expect(week.minutes).toBe(132);
  });

  it("ignores running sessions", () => {
    expect(trainingWeek([w("live", now, 3, 0, false)], now).sessions).toEqual([]);
  });

  it("counts weeks in a row and keeps the streak alive before this week's first training", () => {
    const earlier = [w("a", new Date(2026, 11, 15)), w("b", new Date(2026, 11, 8))];
    expect(trainingWeek(earlier, now).streak).toBe(2);
    expect(trainingWeek([...earlier, w("c", now)], now).streak).toBe(3);
  });

  it("stops the streak at the first empty week", () => {
    expect(trainingWeek([w("a", now), w("b", new Date(2026, 11, 8))], now).streak).toBe(1);
  });
});
