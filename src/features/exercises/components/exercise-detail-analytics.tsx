"use client";

import Link from "@/components/app-link";
import { useI18n } from "@/lib/i18n-provider";
import { workoutHref } from "@/lib/workout-href";
import { splitTone } from "@/lib/split-hue";
import { Plate } from "@/components/plate/plate";
import { VolumeBars } from "./exercise-charts";
import { OneRMCalculator } from "./one-rm-calculator";
import type { VolumePoint } from "@/features/exercises/progress-types";

export type AnalyticsHistoryRow = {
  setId: string;
  workoutId: string;
  workoutName: string | null;
  weight: number;
  reps: number;
  rpe: number | null;
  estimated1RM: number;
  completedAt: string;
};

export type AnalyticsBestPr = {
  weight: number;
  reps: number;
  estimated1RM: number | null;
  achievedAt: string;
};

interface ExerciseDetailAnalyticsProps {
  weightUnit: "KG" | "LB";
  bestPr: AnalyticsBestPr | null;
  volumeBySession: VolumePoint[];
  history: AnalyticsHistoryRow[];
}

export function ExerciseDetailAnalytics({
  weightUnit,
  bestPr,
  volumeBySession,
  history,
}: ExerciseDetailAnalyticsProps) {
  const { t, locale } = useI18n();
  const unit = weightUnit === "LB" ? "lb" : "kg";

  // One block per training, newest first, instead of repeating the date on every set.
  const sessions: Array<{ id: string; name: string; date: Date; sets: AnalyticsHistoryRow[] }> = [];
  for (const row of history) {
    const last = sessions[sessions.length - 1];
    if (last?.id === row.workoutId) last.sets.push(row);
    else
      sessions.push({
        id: row.workoutId,
        name: row.workoutName?.trim() || t("exercises.workoutFallback"),
        date: new Date(row.completedAt),
        sets: [row],
      });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <section className="rounded-[28px] bg-card p-5 sm:p-7">
          <h2 className="section-title mb-5">{t("exercises.volumeTitle")}</h2>
          <VolumeBars data={volumeBySession} unit={unit} />
        </section>
        <OneRMCalculator
          key={bestPr ? `${bestPr.weight}x${bestPr.reps}` : "empty"}
          initialWeight={bestPr?.weight ?? 0}
          initialReps={bestPr?.reps ?? 5}
          weightUnit={weightUnit}
        />
      </div>

      <section className="pt-6">
        <h2 className="section-title">{t("exercises.historyTitle")}</h2>
        {sessions.length === 0 ? (
          <p className="mt-3 max-w-prose text-ink2">{t("exercises.noSetsYet")}</p>
        ) : (
          <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-12 xl:grid-cols-[repeat(2,minmax(0,1fr))]">
            {sessions.map((s, i) => (
              <li key={`${s.id}-${i}`}>
                <Link href={workoutHref(s.id)} className="row !items-start">
                  <Plate tone={splitTone(s.name)} label={s.date.getDate()} className="row-plate h-14 w-14" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="row-name truncate">{s.name}</span>
                      <span className="shrink-0 text-sm text-ink2">
                        {s.date.toLocaleDateString(locale === "de" ? "de-DE" : "en-US", { month: "short", year: "numeric" })}
                      </span>
                    </span>
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      {s.sets.map((set) => (
                        <span
                          key={set.setId}
                          className="rounded-full bg-[var(--sys-fill)] px-2.5 py-1 text-sm font-semibold"
                          title={
                            set.estimated1RM > 0
                              ? `${t("exercises.tableEst1rm")}: ${Math.round(set.estimated1RM * 10) / 10} ${unit}`
                              : undefined
                          }
                        >
                          {set.weight > 0 ? `${set.weight.toLocaleString(locale)} × ` : ""}
                          {set.reps}
                        </span>
                      ))}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
