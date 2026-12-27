import { describe, expect, it } from "vitest";
import { resolveToday, type TodayWorkout } from "../today";
import { resolveWorkoutEnd, trustedPast } from "../workout-end";

// 2026-12-21 is a Monday.
const at = (day: number, hour = 18) => new Date(2026, 11, day, hour);
let n = 0;
const done = (day: number, planSessionId: string | null, name: string | null = null): TodayWorkout => ({
  id: `w${n++}`,
  name,
  planSessionId,
  startedAt: at(day).toISOString(),
  completedAt: at(day, 19).toISOString(),
});
const ppl = {
  id: "p",
  name: "PPL",
  sessions: [
    { id: "push", name: "Push", weekdays: [0] },
    { id: "pull", name: "Pull", weekdays: [2] },
    { id: "legs", name: "Legs", weekdays: [4] },
  ],
};
const rotation = { ...ppl, sessions: ppl.sessions.map((s) => ({ ...s, weekdays: [] })) };

describe("resolveToday with fixed days", () => {
  it("offers the planned day, then says it is done", () => {
    expect(resolveToday([ppl], [], at(21)).offer).toMatchObject({ session: { id: "push" }, kind: "planned" });
    const after = resolveToday([ppl], [done(21, "push")], at(21, 20));
    expect(after.offer).toBeNull();
    expect(after.done).not.toBeNull();
    expect(after.next).toMatchObject({ session: { id: "pull" }, weekday: 2, inDays: 2 });
  });

  it("offers a missed day on the following rest days of the same week", () => {
    expect(resolveToday([ppl], [], at(22)).offer).toMatchObject({ session: { id: "push" }, kind: "missed", missed: 0 });
    expect(resolveToday([ppl], [done(21, "push")], at(22)).offer).toBeNull();
    expect(resolveToday([ppl], [], at(28)).offer).toMatchObject({ session: { id: "push" }, kind: "planned" });
  });

  it("does not ask twice when days are swapped", () => {
    expect(resolveToday([ppl], [done(23, "legs")], at(23, 21)).offer).toBeNull();
    // Friday: legs already done on Wednesday, pull is still missing.
    expect(resolveToday([ppl], [done(21, "push"), done(23, "legs")], at(25)).offer).toMatchObject({
      session: { id: "pull" },
      kind: "missed",
    });
  });

  it("still offers today's session after a free workout, and matches old rows by name", () => {
    expect(resolveToday([ppl], [done(21, null, "Mobility")], at(21, 21)).offer).toMatchObject({ kind: "planned" });
    expect(resolveToday([ppl], [done(21, null, " push ")], at(21, 21)).offer).toBeNull();
  });

  it("ignores a session that was forgotten open", () => {
    const open = { ...done(21, "push"), completedAt: null };
    expect(resolveToday([ppl], [open], at(21, 19)).running).toBe(open);
    expect(resolveToday([ppl], [open], at(23)).running).toBeNull();
  });
});

describe("resolveToday without fixed days", () => {
  it("rotates through the plan", () => {
    expect(resolveToday([rotation], [], at(22)).offer).toMatchObject({ session: { id: "push" }, kind: "rotation" });
    expect(resolveToday([rotation], [done(21, "legs")], at(22)).offer).toMatchObject({ session: { id: "push" } });
    const today = resolveToday([rotation], [done(22, "push")], at(22, 21));
    expect(today.offer).toBeNull();
    expect(today.next).toMatchObject({ session: { id: "pull" }, inDays: null });
  });

  it("has nothing to offer without a plan", () => {
    expect(resolveToday([], [], at(22))).toMatchObject({ plan: null, offer: null, next: null });
  });
});

describe("resolveWorkoutEnd", () => {
  it("ends a forgotten workout with its last set", () => {
    expect(resolveWorkoutEnd(at(21, 18), at(21, 19), at(22, 8))).toEqual(at(21, 19));
    expect(resolveWorkoutEnd(at(21, 18), at(21, 19), new Date(2026, 11, 21, 19, 20))).toEqual(new Date(2026, 11, 21, 19, 20));
    expect(resolveWorkoutEnd(at(21, 18), null, at(21, 20))).toEqual(at(21, 20));
  });

  it("only trusts timestamps from the recent past", () => {
    expect(trustedPast(at(21).toISOString(), at(22))).toEqual(at(21));
    expect(trustedPast(at(23).toISOString(), at(22))).toBeNull();
    expect(trustedPast("nonsense", at(22))).toBeNull();
    expect(trustedPast(undefined)).toBeNull();
  });
});
