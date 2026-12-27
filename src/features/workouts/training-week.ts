/** The parts of a workout list row this needs (server rows and offline ones alike). */
type ListedWorkout = {
  id: string;
  name: string | null;
  startedAt: string;
  completedAt: string | null;
  durationSeconds?: number | null;
  workoutExercises: Array<{ sets: Array<unknown> }>;
};

/** Monday 00:00 (local time) of the week `offset` weeks before `now`. */
function monday(now: Date, offset = 0): Date {
  const m = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // setDate, not milliseconds: a week with a clock change is not 7 × 24 h long.
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7) - offset * 7);
  return m;
}

export type TrainingDay<W> = { date: Date; workout: W | null };

/**
 * This week at a glance: finished sessions (oldest first), one entry per day Monday to
 * Sunday, sets and minutes, and how many weeks in a row had at least one training.
 */
export function trainingWeek<W extends ListedWorkout>(workouts: W[], now = new Date()) {
  const done = workouts
    .filter((w) => w.completedAt)
    .map((w) => ({ w, at: new Date(w.startedAt) }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const from = monday(now);
  const thisWeek = done.filter(({ at }) => at >= from);

  const days: TrainingDay<W>[] = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(from);
    date.setDate(date.getDate() + i);
    const hit = thisWeek.find(({ at }) => at.toDateString() === date.toDateString());
    return { date, workout: hit?.w ?? null };
  });

  // This week counts once it has a training; until then the streak is still alive.
  let streak = 0;
  for (let k = thisWeek.length ? 0 : 1; k < 52; k++) {
    const start = monday(now, k);
    const end = monday(now, k - 1);
    if (!done.some(({ at }) => at >= start && at < end)) break;
    streak++;
  }

  return {
    sessions: thisWeek.map(({ w }) => w),
    days,
    sets: thisWeek.reduce((n, { w }) => n + w.workoutExercises.reduce((m, we) => m + we.sets.length, 0), 0),
    minutes: Math.round(thisWeek.reduce((n, { w }) => n + (w.durationSeconds ?? 0), 0) / 60),
    streak,
  };
}
