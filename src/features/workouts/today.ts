/**
 * What is up today: the running session, today's session from the plan, one that was
 * missed this week, the next one of a plan without fixed days, or rest. Pure, shared by
 * the opening screen and the server (widget, coach context).
 */

export type TodaySession = { id: string; name: string; weekdays?: number[] };
export type TodayPlan<S extends TodaySession = TodaySession> = { id: string; name: string; sessions?: S[] };
export type TodayWorkout = {
  id: string;
  name: string | null;
  startedAt: string;
  completedAt: string | null;
  /** Missing in lists cached by older versions; then the name decides. */
  planSessionId?: string | null;
};

export type TodayState<S extends TodaySession, W extends TodayWorkout, P extends TodayPlan<S>> = {
  plan: P | null;
  /** Session that was started today-ish and not finished. */
  running: W | null;
  /** Offered with one tap; `missed` is the weekday (0 = Monday) it was planned for. */
  offer: { session: S; kind: "planned" | "missed" | "rotation"; missed?: number } | null;
  /** Finished today. */
  done: W | null;
  /** The next training day after today; `inDays` is null for a plan without fixed days. */
  next: { session: S; weekday: number | null; inDays: number | null } | null;
};

/** A session left open longer than this was forgotten, not paused. */
export const FORGOTTEN_AFTER_MS = 6 * 3600_000;
/** A missed day is offered for this many days, within the same week. */
const CATCH_UP_DAYS = 3;

const weekdayOf = (d: Date) => (d.getDay() + 6) % 7;
const dayStart = (d: Date, offset = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);

export function belongsToSession(w: TodayWorkout, s: TodaySession): boolean {
  if (w.planSessionId) return w.planSessionId === s.id;
  return !!w.name && w.name.trim().toLowerCase() === s.name.trim().toLowerCase();
}

export function resolveToday<S extends TodaySession, W extends TodayWorkout, P extends TodayPlan<S>>(
  plans: P[],
  workouts: W[],
  now = new Date()
): TodayState<S, W, P> {
  const newestFirst = [...workouts].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const finished = newestFirst.filter((w) => w.completedAt);
  const running =
    newestFirst.find(
      (w) => !w.completedAt && now.getTime() - new Date(w.startedAt).getTime() < FORGOTTEN_AFTER_MS
    ) ?? null;

  // The plan being trained: the one of the latest session that came from a plan. A plan
  // with fixed days always wins over one without, as in the calendar.
  const usable = plans.filter((p) => p.sessions?.length);
  const bound = usable.filter((p) => p.sessions!.some((s) => s.weekdays?.length));
  const pool = bound.length ? bound : usable;
  const owner = (w: W) => pool.find((p) => p.sessions!.some((s) => belongsToSession(w, s)));
  const latestOfPlan = finished.find(owner);
  const plan = (latestOfPlan && owner(latestOfPlan)) ?? pool[0] ?? null;
  const sessions = plan?.sessions ?? [];

  const today = dayStart(now);
  const doneToday = finished.filter((w) => new Date(w.startedAt) >= today);
  const planDoneToday = doneToday.find((w) => sessions.some((s) => belongsToSession(w, s)));

  if (!plan) return { plan, running, offer: null, done: doneToday[0] ?? null, next: null };

  if (!bound.length) {
    const last = finished.find((w) => sessions.some((s) => belongsToSession(w, s)));
    const lastIndex = last ? sessions.findIndex((s) => belongsToSession(last, s)) : -1;
    const session = sessions[(lastIndex + 1) % sessions.length]!;
    const done = doneToday[0] ?? null;
    return {
      plan,
      running,
      offer: done ? null : { session, kind: "rotation" },
      done,
      next: { session, weekday: null, inDays: null },
    };
  }

  const weekday = weekdayOf(now);
  const on = (d: number) => sessions.find((s) => s.weekdays?.includes(d));
  const doneSince = (s: S, since: Date) =>
    finished.some((w) => new Date(w.startedAt) >= since && belongsToSession(w, s));

  let next: TodayState<S, W, P>["next"] = null;
  for (let k = 1; k <= 7 && !next; k++) {
    const d = (weekday + k) % 7;
    const session = on(d);
    if (session) next = { session, weekday: d, inDays: k };
  }

  const planned = on(weekday) ?? null;
  // Any session of the plan counts for today, so swapped days do not ask twice.
  const done = planDoneToday ?? (planned ? null : (doneToday[0] ?? null));
  if (done) return { plan, running, offer: null, done, next };

  let missed: { session: S; missed: number } | null = null;
  for (let k = 1; k <= CATCH_UP_DAYS && weekday - k >= 0 && !missed; k++) {
    const session = on(weekday - k);
    if (session && session.id !== planned?.id && !doneSince(session, dayStart(now, -weekday))) {
      missed = { session, missed: weekday - k };
    }
  }

  // Pulled forward: today's session was already done on a day that is not one of its own.
  const doneEarly =
    !!planned &&
    finished.some((w) => {
      const at = new Date(w.startedAt);
      return at >= dayStart(now, -weekday) && belongsToSession(w, planned) && !planned.weekdays!.includes(weekdayOf(at));
    });

  const offer =
    planned && !(doneEarly && missed)
      ? { session: planned, kind: "planned" as const }
      : missed
        ? { ...missed, kind: "missed" as const }
        : null;
  return { plan, running, offer, done: null, next };
}
