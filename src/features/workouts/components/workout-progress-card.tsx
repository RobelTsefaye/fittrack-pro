"use client";

import { BarbellSide } from "@/components/plate/plate";
import { useI18n } from "@/lib/i18n-provider";
import type { WorkoutExerciseData } from "../workout-types";
import type { WorkoutProgress } from "../workout-progress";

/**
 * The session as a bar being loaded: one plate per exercise, filling up with every
 * completed set. Sits on the session's colour field.
 */
export function WorkoutProgressBar({
  exercises,
  progress,
  weightLabel,
  hue,
}: {
  exercises: WorkoutExerciseData[];
  progress: WorkoutProgress;
  weightLabel: string;
  hue: string;
}) {
  const { t, locale } = useI18n();
  const setsOf = t("workouts.setsOf", { done: progress.completedSets, total: progress.totalSets });

  return (
    <div className="space-y-2 sm:space-y-3">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={progress.totalSets}
        aria-valuenow={progress.completedSets}
        aria-valuetext={setsOf}
      >
        <BarbellSide
          className="!h-13 sm:!h-20"
          plates={exercises.map((we) => {
            const working = we.sets.filter((s) => !s.isWarmup);
            const done = working.filter((s) => s.isCompleted).length;
            return {
              key: we.id,
              hue,
              size: Math.min(1, 0.62 + working.length * 0.08),
              fill: working.length ? done / working.length : 0,
              title: `${we.exercise.name}: ${done}/${working.length}`,
            };
          })}
        />
      </div>
      <p className="font-semibold sm:text-[1.0625rem] tabular-nums">
        {setsOf}
        {progress.volume > 0
          ? `, ${t("workouts.moved", { volume: `${Math.round(progress.volume).toLocaleString(locale)} ${weightLabel}` })}`
          : ""}
      </p>
    </div>
  );
}
