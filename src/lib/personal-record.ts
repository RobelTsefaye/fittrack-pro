import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { epley1RM } from "@/lib/strength";

type LoggedSet = { setId: string; workoutId: string; weight: number; reps: number; achievedAt: Date };
type RecordSet = LoggedSet & { estimated1RM: number };

/** The sets (oldest first) that beat every set before them, by estimated 1RM. */
export function recordProgression(sets: LoggedSet[]): RecordSet[] {
  const records: RecordSet[] = [];
  let best = 0;
  for (const set of sets) {
    const estimated1RM = epley1RM(set.weight, set.reps);
    if (estimated1RM <= best) continue;
    best = estimated1RM;
    records.push({ ...set, estimated1RM });
  }
  return records;
}

/**
 * Sets that deserve a celebration: records of an exercise that was already trained in
 * another workout. The very first session only sets the mark to beat.
 */
export function celebratedRecords(records: RecordSet[], workoutId: string): RecordSet[] {
  const own = records.filter((r) => r.workoutId === workoutId);
  return records.some((r) => r.workoutId !== workoutId) ? own : [];
}

/**
 * Recomputes the records of one exercise from the logged sets and stores the
 * difference. Correcting or deleting a set therefore also brings back the record it
 * had hidden, or removes the ones that only stood because of a typo.
 */
export async function syncPersonalRecords(
  userId: string,
  exerciseId: string,
  /** Pass the transaction client to commit together with the change of the set. */
  db: Prisma.TransactionClient = prisma
): Promise<RecordSet[]> {
  const [sets, stored] = await Promise.all([
    db.set.findMany({
      where: {
        isWarmup: false,
        weight: { gt: 0 },
        reps: { gt: 0 },
        workoutExercise: { exerciseId, workout: { userId } },
        // Finished workouts count with every filled set, a running one with the ticked ones.
        OR: [{ isCompleted: true }, { workoutExercise: { workout: { completedAt: { not: null } } } }],
      },
      select: {
        id: true,
        weight: true,
        reps: true,
        setNumber: true,
        completedAt: true,
        workoutExercise: { select: { order: true, workout: { select: { id: true, startedAt: true } } } },
      },
    }),
    db.personalRecord.findMany({ where: { userId, exerciseId } }),
  ]);

  const records = recordProgression(
    sets
      .sort(
        (a, b) =>
          a.workoutExercise.workout.startedAt.getTime() - b.workoutExercise.workout.startedAt.getTime() ||
          a.workoutExercise.order - b.workoutExercise.order ||
          a.setNumber - b.setNumber
      )
      .map((s) => ({
        setId: s.id,
        workoutId: s.workoutExercise.workout.id,
        weight: s.weight!,
        reps: s.reps!,
        achievedAt: s.completedAt ?? s.workoutExercise.workout.startedAt,
      }))
  );

  const wanted = new Map(records.map((r) => [r.setId, r]));
  const known = new Set(stored.map((r) => r.setId));
  const outdated = stored.filter((r) => !wanted.has(r.setId)).map((r) => r.id);
  const missing = records.filter((r) => !known.has(r.setId));
  const changed = stored.filter((r) => {
    const w = wanted.get(r.setId);
    return w && (w.weight !== r.weight || w.reps !== r.reps);
  });

  if (outdated.length) await db.personalRecord.deleteMany({ where: { id: { in: outdated } } });
  for (const r of changed) {
    const { weight, reps, estimated1RM } = wanted.get(r.setId)!;
    await db.personalRecord.updateMany({ where: { id: r.id }, data: { weight, reps, estimated1RM } });
  }
  if (missing.length) {
    await db.personalRecord.createMany({
      data: missing.map(({ setId, weight, reps, estimated1RM, achievedAt }) => ({
        userId,
        exerciseId,
        setId,
        weight,
        reps,
        estimated1RM,
        achievedAt,
      })),
      // The Watch sends several sets at once.
      skipDuplicates: true,
    });
  }
  return records;
}

/** After deleting sets: only exercises whose records are affected need the work. */
export async function exercisesWithRecordsIn(workoutId: string): Promise<string[]> {
  const rows = await prisma.personalRecord.findMany({
    where: { set: { workoutExercise: { workoutId } } },
    select: { exerciseId: true },
    distinct: ["exerciseId"],
  });
  return rows.map((r) => r.exerciseId);
}
