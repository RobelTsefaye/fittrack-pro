import { describe, expect, it } from "vitest";
import { celebratedRecords, recordProgression } from "../personal-record";

const at = new Date("2026-11-01T17:00:00Z");
const set = (setId: string, workoutId: string, weight: number, reps: number) => ({
  setId,
  workoutId,
  weight,
  reps,
  achievedAt: at,
});

describe("recordProgression", () => {
  it("keeps only the sets that beat everything before them", () => {
    const records = recordProgression([
      set("a", "w1", 80, 8),
      set("b", "w1", 80, 8), // equal is not better
      set("c", "w1", 80, 6),
      set("d", "w2", 80, 9),
      set("e", "w3", 60, 5),
    ]);
    expect(records.map((r) => r.setId)).toEqual(["a", "d"]);
  });

  it("brings back the older record once a typo is corrected", () => {
    const sets = [set("a", "w1", 80, 8), set("typo", "w2", 825, 8), set("c", "w3", 85, 8)];
    expect(recordProgression(sets).map((r) => r.setId)).toEqual(["a", "typo"]);
    sets[1]!.weight = 82.5;
    expect(recordProgression(sets).map((r) => r.setId)).toEqual(["a", "typo", "c"]);
  });
});

describe("celebratedRecords", () => {
  it("does not celebrate the first session of an exercise", () => {
    const first = recordProgression([set("a", "w1", 80, 8), set("b", "w1", 82.5, 8)]);
    expect(celebratedRecords(first, "w1")).toEqual([]);
  });

  it("celebrates only the records of this workout", () => {
    const records = recordProgression([set("a", "w1", 80, 8), set("b", "w2", 82.5, 8)]);
    expect(celebratedRecords(records, "w2").map((r) => r.setId)).toEqual(["b"]);
    expect(celebratedRecords(records, "w1").map((r) => r.setId)).toEqual(["a"]);
  });
});
