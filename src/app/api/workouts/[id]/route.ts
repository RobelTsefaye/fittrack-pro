import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dashboardCacheTag, workoutsListCacheTag, DEFAULT_REST_TIMER } from "@/lib/constants";
import { exercisesWithRecordsIn, syncPersonalRecords } from "@/lib/personal-record";
import { updateWorkoutSchema } from "@/features/workouts/schemas";
import { readJsonBody, requireUserId, withApi } from "@/lib/api/route-handler";

export const GET = withApi(async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Bearer-token auth too — GET is also used to fetch a workout's detail
  // right after the Watch starts one via plan-sessions/:id/start, which
  // needs to work without the phone app open (see WatchConnectivityPlugin).
  const userId = await requireUserId();

  const { id } = await params;

  const [workout, settings] = await Promise.all([
    prisma.workout.findFirst({
      where: { id, userId },
      include: {
        workoutExercises: {
          include: {
            exercise: { select: { id: true, name: true, muscleGroup: true, equipment: true } },
            sets: { orderBy: { setNumber: "asc" } },
          },
          orderBy: { order: "asc" },
        },
        // Only the flag: whether to offer cardio after this day (phone summary + Watch).
        planSession: { select: { cardioAfter: true } },
      },
    }),
    // Included here (not just read separately by the phone's own settings
    // fetch) so the Watch — via either the JS sync or the native no-phone-
    // open proxy, neither of which has its own access to user settings —
    // computes the rest timer from the user's actual configured duration
    // instead of a hardcoded default. Previously hardcoded to
    // DEFAULT_REST_TIMER (180s) on both the JS and native side, silently
    // diverging from whatever the user had set in Settings.
    prisma.userSettings.findUnique({ where: { userId }, select: { restTimerDefault: true } }),
  ]);

  if (!workout) {
    return NextResponse.json({ error: "Workout not found" }, { status: 404 });
  }

  const { planSession, ...rest } = workout;
  return NextResponse.json({
    data: {
      ...rest,
      cardioAfter: planSession?.cardioAfter ?? false,
      restTimerDefaultSeconds: settings?.restTimerDefault ?? DEFAULT_REST_TIMER,
    },
  });
});

export const PATCH = withApi(async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await requireUserId();

  const { id } = await params;

  const workout = await prisma.workout.findFirst({
    where: { id, userId },
  });

  if (!workout) {
    return NextResponse.json({ error: "Workout not found" }, { status: 404 });
  }

  const body = await readJsonBody(req);
  const parsed = updateWorkoutSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 }
    );
  }

  const updated = await prisma.workout.update({
    where: { id },
    data: {
      ...parsed.data,
      notes: parsed.data.notes ?? undefined,
    },
  });

  revalidateTag(dashboardCacheTag(userId), { expire: 0 });
  revalidateTag(workoutsListCacheTag(userId), { expire: 0 });

  return NextResponse.json({ data: updated });
});

export const DELETE = withApi(async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Bearer-token auth too — the Watch's "Workout abbrechen" hits this
  // directly (see WatchConnectivityPlugin) and needs to work without the
  // phone app open.
  const userId = await requireUserId();

  const { id } = await params;

  const workout = await prisma.workout.findFirst({
    where: { id, userId },
  });

  if (!workout) {
    return NextResponse.json({ error: "Workout not found" }, { status: 404 });
  }

  const affected = await exercisesWithRecordsIn(id);
  await prisma.workout.delete({ where: { id } });
  for (const exerciseId of affected) await syncPersonalRecords(userId, exerciseId);

  revalidateTag(dashboardCacheTag(userId), { expire: 0 });
  revalidateTag(workoutsListCacheTag(userId), { expire: 0 });

  return NextResponse.json({ success: true });
});
