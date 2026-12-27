import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { updateSetSchema } from "@/features/workouts/schemas";
import { trustedPast } from "@/features/workouts/workout-end";
import { celebratedRecords, syncPersonalRecords } from "@/lib/personal-record";
import { readJsonBody, requireUserId, withApi } from "@/lib/api/route-handler";

export const PATCH = withApi(async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; setId: string }> }
) {
  // Bearer-token auth too — the Watch's set logging hits this directly
  // (see WatchConnectivityPlugin) and needs to work without the phone app
  // open.
  const userId = await requireUserId();

  const { id: workoutId, setId } = await params;

  const existing = await prisma.set.findFirst({
    where: {
      id: setId,
      workoutExercise: {
        workoutId,
        workout: { userId },
      },
    },
    include: {
      workoutExercise: { select: { exerciseId: true, workout: { select: { completedAt: true } } } },
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "Set not found" }, { status: 404 });
  }

  const body = await readJsonBody(req);
  const parsed = updateSetSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { completedAt: doneAt, ...changes } = parsed.data;
  const updateData: Record<string, unknown> = changes;

  if (parsed.data.isCompleted === true) {
    // Saving a finished set again (a correction) keeps the time it was done.
    updateData.completedAt = trustedPast(doneAt) ?? existing.completedAt ?? new Date();
  } else if (parsed.data.isCompleted === false) {
    updateData.completedAt = null;
  }

  // FT-ERR-02: set update, rest-timer reset and PR reconciliation commit
  // together or not at all (a failure in the PR step used to leave the set
  // saved, the old record deleted and the client with a 500).
  const { set, personalRecord } = await prisma.$transaction(async (tx) => {
    const set = await tx.set.update({
      where: { id: setId },
      data: updateData,
    });

    // A newly-completed set starts a fresh rest period — any +/-15s nudge
    // carried over from the *previous* period (phone bar, Live Activity, or
    // Watch) would otherwise silently apply to this new one too.
    if (parsed.data.isCompleted === true && !existing.isCompleted) {
      await tx.workout.update({
        where: { id: workoutId },
        data: { restTimerAdjustSeconds: 0 },
      });
    }

    // Edits, also in past sessions, can create, move or remove records.
    let personalRecord = false;
    if (existing.isCompleted || set.isCompleted || existing.workoutExercise.workout.completedAt) {
      const records = await syncPersonalRecords(userId, existing.workoutExercise.exerciseId, tx);
      personalRecord =
        set.isCompleted && celebratedRecords(records, workoutId).some((r) => r.setId === set.id);
    }
    return { set, personalRecord };
  });

  return NextResponse.json({ data: set, personalRecord });
});

export const DELETE = withApi(async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; setId: string }> }
) {
  const userId = await requireUserId();

  const { id: workoutId, setId } = await params;

  const existing = await prisma.set.findFirst({
    where: {
      id: setId,
      workoutExercise: {
        workoutId,
        workout: { userId },
      },
    },
    include: { personalRecord: { select: { exerciseId: true } } },
  });

  if (!existing) {
    return NextResponse.json({ error: "Set not found" }, { status: 404 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.set.delete({ where: { id: setId } });
    if (existing.personalRecord) {
      await syncPersonalRecords(userId, existing.personalRecord.exerciseId, tx);
    }
  });

  return NextResponse.json({ success: true });
});
