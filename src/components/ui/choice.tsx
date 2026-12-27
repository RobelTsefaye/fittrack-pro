"use client";

import { cn } from "@/lib/utils";

/**
 * One value out of a few, all of them visible: a row of buttons instead of a
 * dropdown. The chosen one is filled in the surrounding `--choice` colour
 * (ink by default, the plate colour inside a `.tone`).
 */
export function Choice<T extends string | number | null>({
  label,
  options,
  value,
  onChange,
  hideLabel = false,
  className,
}: {
  label: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  hideLabel?: boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={className}>
      {hideLabel ? null : <p className="mb-2.5 font-semibold">{label}</p>}
      <div className={cn("choice", options.length > 3 && "choice-grid")}>
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
