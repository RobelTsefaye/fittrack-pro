import { BarbellSide, type SidePlate } from "@/components/plate/plate";
import {
  KG_BAR,
  KG_PLATE_WEIGHTS,
  LB_BAR,
  LB_PLATE_WEIGHTS,
  calcPlates,
} from "@/features/tools/plate-math";

/** Competition colours: every weight has its plate. Small change plates are steel. */
const KG_LOOK: Record<number, [hue: string, size: number]> = {
  25: ["#ff4b2b", 1],
  20: ["#2462ff", 1],
  15: ["#ffc21a", 1],
  10: ["#1fa463", 1],
  5: ["#f6f7f9", 0.62],
  2.5: ["#ff4b2b", 0.5],
  1.25: ["#8d939c", 0.4],
};
const LB_LOOK: Record<number, [hue: string, size: number]> = {
  45: ["#2462ff", 1],
  35: ["#ffc21a", 1],
  25: ["#1fa463", 1],
  10: ["#f6f7f9", 0.7],
  5: ["#2462ff", 0.5],
  2.5: ["#8d939c", 0.4],
};

/** The plates on one side of the bar for `target`, innermost first; null when it can't be loaded. */
export function sidePlates(target: number, unit: "KG" | "LB"): SidePlate[] | null {
  const lb = unit === "LB";
  const specs = (lb ? LB_PLATE_WEIGHTS : KG_PLATE_WEIGHTS).map((weight) => ({ weight }));
  const result = calcPlates(target, lb ? LB_BAR : KG_BAR, specs);
  if (result.type !== "plates") return null;
  const look = lb ? LB_LOOK : KG_LOOK;
  return result.plates.flatMap(({ spec, count }) =>
    Array.from({ length: count }, (_, i) => ({
      key: `${spec.weight}-${i}`,
      hue: look[spec.weight]![0],
      size: look[spec.weight]![1],
    })),
  );
}

/** What has to go on the bar for a set, drawn as you would see it. */
export function LoadedSide({ target, unit, className }: { target: number; unit: "KG" | "LB"; className?: string }) {
  const plates = sidePlates(target, unit);
  return plates ? <BarbellSide plates={plates} thickness={12} className={className} /> : null;
}
