import { KG_BAR, LB_BAR } from "@/features/tools/plate-math";

export type WarmupSetDraft = {
  weight: number;
  reps: number;
};

const RAMP = [
  { percentage: 0.5, reps: 8 },
  { percentage: 0.7, reps: 5 },
  { percentage: 0.85, reps: 3 },
] as const;

/** Builds a conservative ramp of up to three sets for the first working weight. */
export function buildWarmupRamp(
  targetWeight: number,
  weightUnit: "KG" | "LB",
  equipment?: string
): WarmupSetDraft[] {
  if (!Number.isFinite(targetWeight) || targetWeight <= 0) return [];

  // Nothing on a barbell is lighter than the bar itself.
  const lightest = equipment === "BARBELL" ? (weightUnit === "LB" ? LB_BAR : KG_BAR) : 0;
  if (lightest >= targetWeight) return [];
  const increment = weightUnit === "LB" ? 5 : 2.5;
  const ramp = RAMP.map(({ percentage, reps }) => ({
    weight: Math.max(
      increment,
      lightest,
      Math.round((targetWeight * percentage) / increment) * increment
    ),
    reps,
  }));
  // Light targets round to the same weight several times; once is enough.
  return ramp.filter((s, i) => s.weight < targetWeight && s.weight !== ramp[i - 1]?.weight);
}
