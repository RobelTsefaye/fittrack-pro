/** No set for this long before "finish" means the button was forgotten. */
const IDLE_MS = 60 * 60_000;

/**
 * When a workout really ended. Finished hours later, it ended with its last set,
 * not when the button was pressed; otherwise a forgotten session counts as an
 * eleven-hour workout.
 */
export function resolveWorkoutEnd(startedAt: Date, lastSetAt: Date | null, finishedAt: Date): Date {
  const start = startedAt.getTime();
  const last = lastSetAt ? Math.max(start, lastSetAt.getTime()) : null;
  const end = Math.max(start, finishedAt.getTime());
  return new Date(last != null && end - last > IDLE_MS ? last : end);
}

/** A client timestamp (offline replay), if it is plausible; else null. */
export function trustedPast(iso: string | undefined, now = new Date(), maxAgeDays = 60): Date | null {
  if (!iso) return null;
  const at = new Date(iso);
  const age = now.getTime() - at.getTime();
  return Number.isFinite(age) && age >= 0 && age <= maxAgeDays * 86_400_000 ? at : null;
}
