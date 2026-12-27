import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { addExerciseToWorkoutSchema } from "@/features/workouts/schemas";
import { findExerciseVisibleToUser } from "@/features/exercises/history-core";
import { readJsonBody, requireUserId, withApi } from "@/lib/api/route-handler";

export const POST = withApi(async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await requireUserId();

  const { id: workoutId } = await params;

  const workout = await prisma.workout.findFirst({
    where: { id: workoutId, userId: userId, completedAt: null },
  });

  if (!workout) {
    return NextResponse.json(
      { error: "Workout not found or already completed" },
      { status: 404 }
    );
  }

  const body = await readJsonBody(req);
  const parsed = addExerciseToWorkoutSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 }
    );
  }

  const exercise = await findExerciseVisibleToUser(parsed.data.exerciseId, userId);
  if (!exercise) {
    return NextResponse.json({ error: "Exercise not found" }, { status: 404 });
  }

  // Get the next order number
  const lastExercise = await prisma.workoutExercise.findFirst({
    where: { workoutId },
    orderBy: { order: "desc" },
  });

  const workoutExercise = await prisma.workoutExercise.create({
    data: {
      workoutId,
      ...parsed.data,
      order: (lastExercise?.order ?? 0) + 1,
    },
    include: {
      exercise: { select: { id: true, name: true, muscleGroup: true, equipment: true } },
      sets: true,
    },
  });

  return NextResponse.json({ data: workoutExercise }, { status: 201 });
});
