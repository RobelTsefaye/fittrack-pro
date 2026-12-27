"use client";

import { useMemo } from "react";
import Link from "@/components/app-link";
import { Plate } from "@/components/plate/plate";
import { useI18n } from "@/lib/i18n-provider";
import { splitTone } from "@/lib/split-hue";
import { useCountUp } from "@/lib/use-count-up";
import { workoutHref } from "@/lib/workout-href";
import type { WorkoutListItemDTO } from "@/features/workouts/workouts-list-data";
import { trainingWeek } from "@/features/workouts/training-week";

/** Monday to Sunday as plates, and the week's numbers as one sentence. */
export function WeekStrip({ workouts }: { workouts: WorkoutListItemDTO[] }) {
  const { t, locale } = useI18n();
  const week = useMemo(() => trainingWeek(workouts), [workouts]);
  const count = Math.round(useCountUp(week.sessions.length));
  const sets = Math.round(useCountUp(week.sets));
  const minutes = Math.round(useCountUp(week.minutes));
  const today = new Date().toDateString();
  const de = locale === "de";

  return (
    <section aria-label={t("workouts.week.title")} className="space-y-4 lg:space-y-7">
      <div className="week">
        {week.days.map(({ date, workout }, i) => {
          const isToday = date.toDateString() === today;
          const name = workout?.name?.trim() || t("workouts.workoutFallback");
          const face = (
            <>
              <Plate
                state={workout ? "solid" : "open"}
                tone={workout ? splitTone(workout.name) : null}
                label={date.getDate()}
              />
              {date.toLocaleDateString(de ? "de-DE" : "en-US", { weekday: "short" })}
            </>
          );
          const props = {
            "data-today": isToday || undefined,
            "data-done": workout ? true : undefined,
            style: { ["--i" as string]: i },
          };
          return workout && !workout.id.startsWith("watch-offline:") ? (
            <Link key={i} href={workoutHref(workout.id)} aria-label={`${name}, ${date.toLocaleDateString(de ? "de-DE" : "en-US")}`} {...props}>
              {face}
            </Link>
          ) : (
            <div key={i} {...props}>{face}</div>
          );
        })}
      </div>

      <p className="week-line">
        {week.sessions.length === 0 ? (
          t("workouts.week.empty")
        ) : (
          <>
            <b>{count}</b> {t(week.sessions.length === 1 ? "workouts.week.sessionOne" : "workouts.week.sessionMany")},{" "}
            <b>{sets}</b> {t("workouts.week.setsIn")}{" "}
            <b>{`${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`}</b> {t("workouts.week.hours")}.
          </>
        )}
        {week.streak > 1 ? (
          <>
            {" "}
            <b>{week.streak}</b> {t("workouts.week.streakLine")}.
          </>
        ) : null}
      </p>
    </section>
  );
}
