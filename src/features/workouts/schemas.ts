import { z } from "zod";

const isoDateTime = z.string().datetime({ offset: true });

export const createWorkoutSchema = z.object({
  name: z.string().max(100).optional(),
  planSessionId: z.string().uuid().optional(),
  /** Real start of a workout that began offline. */
  startedAt: isoDateTime.optional(),
  /** Started by a tap in the app: close forgotten sessions first. */
  resume: z.boolean().optional(),
});

export const startPlanSessionSchema = createWorkoutSchema.pick({ startedAt: true, resume: true });

export const completeWorkoutSchema = z.object({
  /** Real end of a workout that was finished offline. */
  completedAt: isoDateTime.optional(),
});

export const updateWorkoutSchema = z.object({
  name: z.string().max(100).nullable().optional(),
  notes: z.string().max(1000).optional(),
});

export const addExerciseToWorkoutSchema = z.object({
  exerciseId: z.string().uuid(),
  /** Plan targets of a session that was started offline. */
  repMin: z.number().int().min(1).max(100).nullable().optional(),
  repMax: z.number().int().min(1).max(100).nullable().optional(),
  restSeconds: z.number().int().min(15).max(900).nullable().optional(),
});

export const adjustRestTimerSchema = z.object({
  deltaSeconds: z.number().int().min(-3600).max(3600),
});

export const addSetSchema = z.object({
  reps: z.number().int().min(0).max(999).optional(),
  weight: z.number().min(0).max(9999).optional(),
  durationSeconds: z.number().int().min(0).optional(),
  rpe: z.number().min(1).max(10).optional(),
  isWarmup: z.boolean().optional(),
});

export const updateSetSchema = addSetSchema.extend({
  isCompleted: z.boolean().optional(),
  /** When the set was really done (offline replay); defaults to now. */
  completedAt: isoDateTime.optional(),
  /** null clears a previously saved RPE. */
  rpe: z.number().min(1).max(10).nullable().optional(),
});

export type CreateWorkoutInput = z.infer<typeof createWorkoutSchema>;
export type UpdateWorkoutInput = z.infer<typeof updateWorkoutSchema>;
export type AddSetInput = z.infer<typeof addSetSchema>;
export type UpdateSetInput = z.infer<typeof updateSetSchema>;
