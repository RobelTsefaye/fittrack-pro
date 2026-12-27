"use client";

import type { ReactNode } from "react";
import { FitTitle } from "@/components/plate/fit-title";
import { LoadedSide } from "@/components/plate/loaded-side";
import { CountUp } from "@/components/plate/count-up";
import { useI18n } from "@/lib/i18n-provider";
import { equipmentLabel, muscleGroupLabel } from "@/lib/muscle-group-label";
import { muscleTone, toneVars } from "@/lib/split-hue";
import type { ProgressPoint } from "@/features/exercises/progress-types";
import { StrengthCurve } from "./exercise-charts";
import type { AnalyticsBestPr } from "./exercise-detail-analytics";

/** The exercise in its colour: name, record and how the strength got there. */
export function ExerciseHero({
  as,
  name,
  muscleGroup,
  equipment,
  weightUnit,
  bestPr,
  progress,
  actions,
  note,
}: {
  as?: "h1" | "h2";
  name: string;
  muscleGroup: string;
  equipment: string;
  weightUnit: "KG" | "LB";
  bestPr: AnalyticsBestPr | null;
  progress: ProgressPoint[];
  actions?: ReactNode;
  note?: string;
}) {
  const { t, locale } = useI18n();
  const unit = weightUnit === "LB" ? "lb" : "kg";
  const est = bestPr?.estimated1RM ?? null;

  return (
    <header className="field p-4 sm:p-8 lg:p-10" style={toneVars(muscleTone(muscleGroup))}>
      {actions ? <div className="mb-4 flex sm:mb-6 items-center justify-between gap-3">{actions}</div> : null}
      <FitTitle as={as ?? "h1"} max={112}>{name}</FitTitle>
      <p className="mt-2 text-[1.0625rem] font-semibold">
        {muscleGroupLabel(t, muscleGroup)}, {equipmentLabel(t, equipment)}
        {note ? <span className="block">{note}</span> : null}
      </p>

      <div className="mt-5 grid items-end gap-x-10 gap-y-5 sm:mt-8 lg:mt-12 lg:grid-cols-[auto_minmax(0,1fr)]">
        {est != null && bestPr ? (
          <div>
            <p className="font-display text-6xl leading-[0.9] font-extrabold sm:text-8xl">
              <CountUp value={Math.round(est)} />
              <span className="ml-1.5 text-3xl">{unit}</span>
            </p>
            <p className="mt-2 font-semibold">{t("exercises.tableEst1rm")}</p>
            <p className="font-semibold">
              {t("exercises.bestSet")}: {bestPr.weight.toLocaleString(locale)} {unit} × {bestPr.reps},{" "}
              {new Date(bestPr.achievedAt).toLocaleDateString(locale === "de" ? "de-DE" : "en-US", { dateStyle: "medium" })}
            </p>
            {equipment === "BARBELL" ? (
              <LoadedSide target={bestPr.weight} unit={weightUnit} className="loaded-on-field mt-3 !h-14 w-60" />
            ) : null}
          </div>
        ) : (
          <p className="text-2xl font-bold tracking-tight">{t("exercises.noPrYet")}</p>
        )}
        <StrengthCurve data={progress} unit={unit} />
      </div>
    </header>
  );
}
