import type { ExerciseHistorySession, PreviousSetEntry } from "./previous-logs-types";

/**
 * The trainer: decides what the next set of an exercise should be, from the last
 * sessions (`planExercise`) and from what already happened today (`adaptToToday`).
 * Pure functions, shared by the phone, the server and, through both, the Watch.
 * The rules are written down in project-docs/training-logic.md.
 */

export type WeightUnit = "KG" | "LB";

/** Target rep range from the plan, e.g. 6–8. */
export type RepRange = { min: number; max: number };

export type ProgressionSuggestion = {
  /** Position among the working (non-warmup) sets. */
  setIndex: number;
  weight: number;
  reps: number;
  kind: "increase" | "hold" | "decrease";
};

/** Why the trainer suggests this; `workouts.coach.<key>` in the messages. */
export type CoachReason =
  | { key: "increase"; weight: number }
  | { key: "increaseFast"; weight: number }
  | { key: "oneMoreRep" }
  | { key: "bigStep"; weight: number; reps: number }
  | { key: "repeat"; days: number }
  | { key: "comeback"; days: number }
  | { key: "reset"; count: number }
  | { key: "todayLighter" }
  | { key: "todayHeavier" };

export type ExercisePlan = {
  sets: ProgressionSuggestion[];
  reason: CoachReason | null;
  range: RepRange | null;
  /** Smallest weight jump this exercise allows. */
  step: number;
};

const DAY_MS = 86_400_000;
/** From here on the last values are repeated instead of increased. */
const REPEAT_AFTER_DAYS = 14;
/** From here on the first session back is lighter. */
const COMEBACK_AFTER_DAYS = 28;
const LONG_COMEBACK_AFTER_DAYS = 56;
/** Sessions in a row without progress before the weight goes down. */
const STALL_SESSIONS = 3;

type LoggedSet = { weight: number; reps: number; rpe: number | null };

const round2 = (n: number) => Math.round(n * 100) / 100;
const isMultiple = (value: number, step: number) =>
  Math.abs(value / step - Math.round(value / step)) < 0.001;

function loggedSets(sets: PreviousSetEntry[]): LoggedSet[] {
  return sets
    .filter((s) => s.weight != null && s.reps != null && s.reps > 0)
    .map((s) => ({ weight: s.weight!, reps: s.reps!, rpe: s.rpe }));
}

const topWeight = (sets: LoggedSet[]) => Math.max(...sets.map((s) => s.weight));

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)]!;
}

/** Round down to a loadable weight that is lighter than `from` by at least one step. */
function lighter(from: number, factor: number, step: number): number {
  const target = Math.floor(round2((from * factor) / step)) * step;
  return round2(Math.max(step, Math.min(target, from - step)));
}

/**
 * The jump between two weights of this exercise. Read from the weights that were
 * actually used (a gym with 2 kg dumbbell steps is not one with 2.5 kg steps);
 * without history the usual step for the equipment.
 */
export function weightStep(
  equipment: string | null | undefined,
  weightUnit: WeightUnit,
  usedWeights: number[] = []
): number {
  const used = [...new Set(usedWeights.filter((w) => w > 0))];
  if (weightUnit === "LB") {
    return [5, 2.5].find((step) => used.every((w) => isMultiple(w, step))) ?? 2.5;
  }
  const stack = equipment === "MACHINE" || equipment === "CABLE";
  if (stack && used.length >= 3 && used.every((w) => isMultiple(w, 5))) return 5;
  const usual = equipment === "DUMBBELL" || equipment === "KETTLEBELL" ? 2 : 2.5;
  return [usual, 2.5, 2, 1.25, 1, 0.5].find((step) => used.every((w) => isMultiple(w, step))) ?? usual;
}

/** Without a range in the plan: the one the last sessions were trained in. */
export function inferRepRange(sessions: LoggedSet[][]): RepRange {
  const reps = median(sessions.slice(0, 4).flatMap((sets) => sets.map((s) => s.reps)));
  if (reps <= 6) return { min: 4, max: 6 };
  if (reps <= 10) return { min: 6, max: 10 };
  if (reps <= 15) return { min: 10, max: 15 };
  return { min: 15, max: Math.max(20, reps + 5) };
}

/** Reps that must be reached before the weight goes up; two extra when the jump is large. */
function repsToEarn(weight: number, step: number, range: RepRange): number {
  return range.max + (weight > 0 && step / weight > 0.1 ? 2 : 0);
}

/** Heavier than the session before, or more reps at the same weight. */
function improved(now: LoggedSet[], before: LoggedSet[]): boolean {
  const weight = topWeight(now);
  if (weight !== topWeight(before)) return weight > topWeight(before);
  const reps = (sets: LoggedSet[]) => sets.filter((s) => s.weight === weight).map((s) => s.reps);
  const a = reps(now);
  const b = reps(before);
  const n = Math.min(a.length, b.length);
  const sum = (list: number[]) => list.slice(0, n).reduce((t, r) => t + r, 0);
  return sum(a) > sum(b) || (sum(a) === sum(b) && a.length > b.length);
}

/** How many sessions in a row brought no progress at the current weight. */
function stalledSessions(sessions: { sets: LoggedSet[]; at: number }[]): number {
  let count = 0;
  for (let i = 0; i + 1 < sessions.length; i++) {
    const now = sessions[i]!;
    const before = sessions[i + 1]!;
    const afterBreak = now.at - before.at >= REPEAT_AFTER_DAYS * DAY_MS;
    const wentDown = topWeight(now.sets) < topWeight(before.sets);
    if (afterBreak || wentDown || improved(now.sets, before.sets)) break;
    count++;
  }
  return count;
}

/**
 * The plan for the next session of one exercise. `sessions` newest first; `now` is
 * the start of the session that is being planned. Null without usable history.
 */
export function planExercise({
  sessions,
  range: planRange,
  equipment,
  weightUnit,
  now,
}: {
  sessions: ExerciseHistorySession[];
  range?: RepRange | null;
  equipment?: string | null;
  weightUnit: WeightUnit;
  now: Date;
}): ExercisePlan | null {
  const past = sessions
    .map((s) => ({ sets: loggedSets(s.sets), at: new Date(s.date).getTime() }))
    .filter((s) => s.sets.length > 0);
  const latest = past[0];
  if (!latest) return null;

  const step = weightStep(equipment, weightUnit, past.flatMap((s) => s.sets.map((x) => x.weight)));
  const range = planRange ?? inferRepRange(past.map((s) => s.sets));
  const top = topWeight(latest.sets);
  const days = Math.floor((now.getTime() - latest.at) / DAY_MS);

  const result = (
    reason: CoachReason | null,
    toSet: (set: LoggedSet) => Omit<ProgressionSuggestion, "setIndex">
  ): ExercisePlan => ({
    sets: latest.sets.map((set, setIndex) => ({ setIndex, ...toSet(set) })),
    reason,
    range,
    step,
  });

  if (days >= COMEBACK_AFTER_DAYS && top > 0) {
    const factor = days >= LONG_COMEBACK_AFTER_DAYS ? 0.8 : 0.9;
    return result({ key: "comeback", days }, (s) => ({
      weight: s.weight > 0 ? lighter(s.weight, factor, step) : 0,
      reps: Math.min(s.reps, range.max),
      kind: s.weight > 0 ? "decrease" : "hold",
    }));
  }
  if (days >= REPEAT_AFTER_DAYS) {
    return result({ key: "repeat", days }, (s) => ({ weight: s.weight, reps: s.reps, kind: "hold" }));
  }

  // A session that was cut short proves nothing about the sets that are missing.
  const cutShort = past.length > 1 && latest.sets.length < past[1]!.sets.length - 1;
  const earned = (weight: number) =>
    !cutShort &&
    latest.sets.filter((s) => s.weight === weight).every((s) => s.reps >= repsToEarn(weight, step, range));

  // No weight, no plan range: bodyweight work simply gets more reps.
  const repsOnly = top === 0 && (!planRange || equipment !== "BODYWEIGHT");

  if (!repsOnly && earned(top)) {
    const best = Math.max(...past.map((s) => topWeight(s.sets)));
    const rpes = latest.sets.flatMap((s) => (s.rpe != null ? [s.rpe] : []));
    const easy = rpes.length > 0 && Math.max(...rpes) <= 7;
    const jump = 2 * step;
    // Two steps at once when it was clearly easy, or on the way back to a known weight.
    const fast = top > 0 && ((easy && jump / top <= 0.05) || best >= top + jump);
    const delta = fast ? jump : step;
    const weight = round2(top + delta);
    return result({ key: fast ? "increaseFast" : "increase", weight }, (s) =>
      s.weight === top || earned(s.weight)
        ? { weight: round2(s.weight + delta), reps: range.min, kind: "increase" }
        : { weight: s.weight, reps: s.reps + 1, kind: "hold" }
    );
  }

  const stalled = stalledSessions(past);
  if (stalled >= STALL_SESSIONS && top > step) {
    return result({ key: "reset", count: stalled }, (s) => ({
      weight: s.weight > step ? lighter(s.weight, 0.9, step) : s.weight,
      reps: range.max,
      kind: "decrease",
    }));
  }

  const target = repsToEarn(top, step, range);
  const nextWeight = round2(top + step);
  const bigStep = top > 0 && target > range.max && latest.sets.every((s) => s.reps >= range.max);
  const plan = result(bigStep ? { key: "bigStep", weight: nextWeight, reps: target } : { key: "oneMoreRep" }, (s) => {
    // Lighter back-off sets that are done catch up, but never pass the heaviest set.
    if (s.weight > 0 && s.weight < top && earned(s.weight)) {
      return { weight: Math.min(top, round2(s.weight + step)), reps: range.min, kind: "increase" };
    }
    const cap = repsOnly ? Infinity : Math.max(s.reps, repsToEarn(s.weight, step, range));
    return { weight: s.weight, reps: Math.min(cap, s.reps + 1), kind: "hold" };
  });
  // Every set is at the cap already (after a session that was cut short): just repeat it.
  const asksForMore = plan.sets.some((s, i) => s.reps > latest.sets[i]!.reps || s.weight > latest.sets[i]!.weight);
  return asksForMore ? plan : { ...plan, reason: null };
}

/** One of today's working sets, in order. */
export type TodaySet = {
  weight: number | null;
  reps: number | null;
  rpe: number | null;
  isCompleted: boolean;
};

/**
 * Turns the plan into suggestions for exactly today's sets. What was already lifted
 * today counts more than the plan: a different weight carries over, a missed set
 * makes the next one lighter, a clearly easy one heavier.
 */
export function adaptToToday(
  plan: ExercisePlan | null,
  today: TodaySet[],
  fallback: { range?: RepRange | null; step: number }
): { sets: ProgressionSuggestion[]; reason: CoachReason | null } {
  const range = plan?.range ?? fallback.range ?? null;
  const step = plan?.step ?? fallback.step;
  const planned = (i: number): ProgressionSuggestion | null =>
    plan && plan.sets.length > 0
      ? { ...plan.sets[Math.min(i, plan.sets.length - 1)]!, setIndex: i }
      : null;

  let lastIndex = -1;
  today.forEach((s, i) => {
    if (s.isCompleted && s.weight != null && (s.reps ?? 0) > 0) lastIndex = i;
  });
  const last = lastIndex >= 0 ? today[lastIndex]! : null;

  let reason = plan?.reason ?? null;
  let change: "lighter" | "heavier" | null = null;
  let base = 0;
  let baseReps = 0;
  if (last) {
    const weight = last.weight!;
    const reps = last.reps!;
    const expected = planned(lastIndex)?.reps ?? reps;
    base = weight;
    baseReps = Math.min(reps, range ? range.max : reps);
    if (range && weight > step && reps < range.min && reps < expected) {
      // The weight that should allow the bottom of the range plus one, by Epley.
      const oneRm = weight * (1 + reps / 30);
      const fit = Math.floor(round2(oneRm / (1 + (range.min + 1) / 30) / step)) * step;
      base = round2(Math.min(weight - step, Math.max(fit, weight * 0.8 - ((weight * 0.8) % step))));
      baseReps = Math.min(range.max, range.min + 1);
      change = "lighter";
    } else if (
      range &&
      weight > 0 &&
      (last.rpe ?? 0) < 9 &&
      (reps >= repsToEarn(weight, step, range) + 3 ||
        (last.rpe != null && last.rpe <= 6 && reps >= expected && step / weight <= 0.05))
    ) {
      base = round2(weight + step);
      baseReps = range.min;
      change = "heavier";
    }
  }

  const sets: ProgressionSuggestion[] = [];
  today.forEach((s, i) => {
    if (s.isCompleted) return;
    const own = planned(i);
    if (!last || i < lastIndex) {
      if (own) sets.push(own);
      return;
    }
    const ref = planned(lastIndex);
    if (own && ref && !change && last.weight === ref.weight) {
      // On plan. After a set that fell short, do not ask for more than it brought.
      const fellShort = own.weight === ref.weight && last.reps! < ref.reps;
      sets.push(fellShort ? { ...own, reps: Math.min(own.reps, last.reps!) } : own);
      return;
    }
    // Off plan: keep the distance the plan has between the two sets (back-off sets).
    const ratio = own && ref && ref.weight > 0 ? own.weight / ref.weight : 1;
    const weight = ratio === 1 ? base : round2(Math.round((base * ratio) / step) * step);
    const kind = change === "lighter" ? "decrease" : change === "heavier" ? "increase" : "hold";
    sets.push({ setIndex: i, weight, reps: ratio === 1 ? baseReps : own!.reps, kind });
  });

  if (sets.length === 0) reason = null;
  else if (change === "lighter") reason = { key: "todayLighter" };
  else if (change === "heavier") reason = { key: "todayHeavier" };
  return { sets, reason };
}
