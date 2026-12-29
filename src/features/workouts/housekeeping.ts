import { prisma } from "@/lib/prisma";
import { FORGOTTEN_AFTER_MS } from "./today";

/**
 * Before something new starts: closes sessions that were forgotten open. With logged
 * sets they end with the last one; if nothing was ever entered they are removed.
 */
export async function closeForgottenWorkouts(userId: string, now = new Date()): Promise<void> {
  const open = await prisma.workout.findMany({
    where: { userId, completedAt: null, startedAt: { lt: new Date(now.getTime() - FORGOTTEN_AFTER_MS) } },
    select: {
      id: true,
      startedAt: true,
      notes: true,
      workoutExercises: {
        select: { sets: { select: { reps: true, weight: true, isCompleted: true, completedAt: true } } },
      },
    },
  });
  for (const w of open) {
    const sets = w.workoutExercises.flatMap((we) => we.sets);
    const times = sets.flatMap((s) => (s.isCompleted && s.completedAt ? [s.completedAt.getTime()] : []));
    if (times.length > 0) {
      const last = Math.max(...times);
      // Still being trained: a very long session, not a forgotten one.
      if (now.getTime() - last < FORGOTTEN_AFTER_MS) continue;
      const end = Math.max(last, w.startedAt.getTime());
      // Same as pressing finish: filled sets count, ticked or not.
      await prisma.set.updateMany({
        where: { workoutExercise: { workoutId: w.id }, isWarmup: false, reps: { gt: 0 }, isCompleted: false },
        data: { isCompleted: true, completedAt: new Date(end) },
      });
      await prisma.workout.updateMany({
        where: { id: w.id, completedAt: null },
        data: {
          completedAt: new Date(end),
          durationSeconds: Math.round((end - w.startedAt.getTime()) / 1000),
        },
      });
    } else if (!w.notes && sets.every((s) => s.reps == null && s.weight == null && !s.isCompleted)) {
      await prisma.workout.deleteMany({ where: { id: w.id, completedAt: null } });
    }
  }
}

/**
 * Replaying a start that the device made on its own because the server did not answer: the
 * server may have created the same workout anyway, just too late. Removes those, but only
 * while nobody touched them.
 */
export async function removeUnusedStarts(
  userId: string,
  { planSessionId, name, startedAt }: { planSessionId: string | null; name: string | null; startedAt: Date }
): Promise<void> {
  const at = startedAt.getTime();
  await prisma.workout.deleteMany({
    where: {
      userId,
      planSessionId,
      name,
      completedAt: null,
      notes: null,
      startedAt: { gte: new Date(at - 60_000), lte: new Date(at + 60_000) },
      workoutExercises: {
        every: { sets: { every: { isCompleted: false, reps: null, weight: null, rpe: null } } },
      },
    },
  });
}
