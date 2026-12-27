import { cn } from "@/lib/utils";
import type { Tone } from "@/lib/split-hue";

/**
 * A bumper plate seen from the front: the app's one sign for "a training". The
 * number in the hub is whatever weighs in there (day of the month, session count).
 */
export function Plate({
  tone,
  label,
  className,
  state = "solid",
}: {
  tone?: Tone | null;
  label?: string | number | null;
  className?: string;
  /** `open` = nothing trained, `next` = planned, `solid` = done. */
  state?: "solid" | "open" | "next";
}) {
  const hue = tone?.hue ?? "currentColor";
  if (state !== "solid") {
    return (
      <svg viewBox="0 0 48 48" className={cn("shrink-0", className)} aria-hidden>
        <circle
          cx="24"
          cy="24"
          r="22.5"
          fill={state === "next" ? hue : "currentColor"}
          fillOpacity={state === "next" ? 0.16 : 0.07}
          stroke={state === "next" ? hue : "none"}
          strokeWidth="2.5"
        />
        {label != null ? (
          <text x="24" y="24" className="plate-label" fill="currentColor" fillOpacity={state === "next" ? 1 : 0.62}>
            {label}
          </text>
        ) : null}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" className={cn("shrink-0", className)} aria-hidden>
      <circle cx="24" cy="24" r="24" fill={hue} />
      <circle cx="24" cy="24" r="20.4" fill="none" stroke="#000" strokeOpacity=".2" strokeWidth="1.4" />
      <circle cx="24" cy="24" r="13.2" fill="#0b0c0f" />
      {label != null ? (
        <text x="24" y="24" className="plate-label" fill="#fff">
          {label}
        </text>
      ) : (
        <circle cx="24" cy="24" r="4.2" fill="#c3c8d0" />
      )}
    </svg>
  );
}

/** One plate of a barbell drawn from the side. */
export type SidePlate = {
  key: string;
  hue: string;
  /** Diameter, 0–1 of the bar's height. */
  size?: number;
  /** 0–1: how much of the plate is already "on" (fills from the bottom). */
  fill?: number;
  title?: string;
};

/**
 * One end of a barbell in side view, loaded with `plates` (first = innermost).
 * Used for workout progress, plans and the plates per side of a set.
 */
export function BarbellSide({
  plates,
  className,
  thickness = 14,
  label,
}: {
  plates: SidePlate[];
  className?: string;
  thickness?: number;
  label?: string;
}) {
  return (
    <div
      className={cn("barbell-side", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <span className="barbell-shaft" />
      <span className="barbell-collar" />
      <span className="barbell-stack">
        {plates.map((p, i) => (
          <span
            key={p.key}
            className="barbell-plate"
            title={p.title}
            style={{
              ["--plate" as string]: p.hue,
              ["--i" as string]: i,
              height: `${(p.size ?? 1) * 100}%`,
              width: thickness,
            }}
          >
            <span className="barbell-plate-fill" style={{ transform: `scaleY(${p.fill ?? 1})` }} />
          </span>
        ))}
        <span className="barbell-clip" />
      </span>
      <span className="barbell-sleeve" />
    </div>
  );
}

/** The app mark: a plate cut open to an F. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("shrink-0", className)} aria-hidden>
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M24 0a24 24 0 1 0 0 48 24 24 0 0 0 0-48Zm-7.6 12.2h17.4v6.6H23.6v3.9h8.8v6.4h-8.8v7.1h-7.2v-24Z"
      />
    </svg>
  );
}
