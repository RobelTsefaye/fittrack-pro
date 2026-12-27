"use client";

import { useCountUp } from "@/lib/use-count-up";

/** A number that runs up to its value when it appears. */
export function CountUp({ value }: { value: number }) {
  return <>{Math.round(useCountUp(value)).toLocaleString()}</>;
}
