"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n-provider";

function epley(weight: number, reps: number) {
  if (reps < 1 || weight <= 0) return 0;
  return weight * (1 + reps / 30);
}

// Percentage of 1RM for each rep count (Prilepin / general)
const REP_PERCENTAGES: [number, number][] = [
  [1, 100], [2, 97], [3, 94], [4, 92], [5, 89],
  [6, 86], [8, 81], [10, 75], [12, 70], [15, 65],
];

interface OneRMCalculatorProps {
  /** Pre-fill from best PR if available */
  initialWeight?: number;
  initialReps?: number;
  weightUnit: "KG" | "LB";
}

export function OneRMCalculator({ initialWeight = 0, initialReps = 5, weightUnit }: OneRMCalculatorProps) {
  const { t, locale } = useI18n();
  const [weight, setWeight] = useState(initialWeight > 0 ? initialWeight : 0);
  const [reps, setReps] = useState(initialReps);

  const unit = weightUnit.toLowerCase();
  const oneRM = epley(weight, reps);
  const tile = "block rounded-[20px] border-2 border-transparent bg-raised pt-2 pb-2.5 transition-colors focus-within:border-foreground";

  return (
    <section className="rounded-[28px] bg-card p-5 sm:p-7">
      <h2 className="section-title">{t("records.oneRmTitle")}</h2>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <label className={tile}>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step={2.5}
            value={weight || ""}
            onChange={(e) => setWeight(parseFloat(e.target.value) || 0)}
            placeholder="0"
            className="big-field no-spin"
          />
          <span className="block text-center text-sm font-medium text-ink2">{unit}</span>
        </label>
        <label className={tile}>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={30}
            step={1}
            value={reps}
            onChange={(e) => setReps(parseInt(e.target.value) || 1)}
            className="big-field no-spin"
          />
          <span className="block text-center text-sm font-medium text-ink2">{t("records.reps")}</span>
        </label>
      </div>

      {oneRM > 0 && (
        <dl className="mt-6 space-y-1.5" aria-live="polite">
          {REP_PERCENTAGES.map(([count, pct]) => (
            // How much is left of the maximum at each rep count, as a bar.
            <div key={count} className="grid grid-cols-[4.5rem_1fr] items-center gap-3">
              <dt className="text-[0.9375rem] text-ink2">
                {count} {t("records.reps")}
              </dt>
              <dd className="relative h-10">
                <span
                  aria-hidden
                  className={`absolute inset-y-0 left-0 rounded-xl transition-[width] duration-500 ease-[var(--ease-out)] ${count === reps ? "bg-tone" : "bg-raised"}`}
                  style={{ width: `${pct}%` }}
                />
                <span
                  className={`relative flex h-full items-center px-3.5 font-bold ${count === reps ? "text-tone-ink" : ""}`}
                >
                  {Math.round((pct / 100) * oneRM).toLocaleString(locale)} {unit}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
