import type { CSSProperties } from "react";

/**
 * A plate colour per training split, borrowed from the colours of bumper plates,
 * so a session reads at a glance: push red, pull blue, legs yellow… Anything else
 * gets a stable colour from its name.
 */
export type Tone = {
  /** The plate colour itself (fields, plates, filled controls). */
  hue: string;
  /** Text and icons on top of the plate colour. */
  ink: string;
};

const DARK = "#0b0c0f";
const LIGHT = "#ffffff";

const RED: Tone = { hue: "#ff4b2b", ink: DARK };
const BLUE: Tone = { hue: "#2462ff", ink: LIGHT };
const YELLOW: Tone = { hue: "#ffc21a", ink: DARK };
const TEAL: Tone = { hue: "#14b8c4", ink: DARK };
const PINK: Tone = { hue: "#ff5c9a", ink: DARK };
const ORANGE: Tone = { hue: "#ff8a1f", ink: DARK };
/** No split at all (rest day, unnamed session): bare steel. */
export const STEEL: Tone = { hue: "#c3c8d0", ink: DARK };

const SPLITS: Array<[RegExp, Tone]> = [
  [/push|brust|chest/i, RED],
  [/pull|rücken|ruecken|back/i, BLUE],
  [/leg|bein|lower|unterk/i, YELLOW],
  [/upper|oberk/i, TEAL],
  [/full|ganzk/i, ORANGE],
  [/cardio|lauf|run|rad|bike|swim/i, PINK],
  [/arm|schulter|shoulder/i, ORANGE],
];
const FALLBACK = [RED, BLUE, YELLOW, TEAL, ORANGE, PINK];

export function splitTone(name: string | null | undefined): Tone {
  const n = name?.trim() ?? "";
  if (!n) return STEEL;
  const hit = SPLITS.find(([re]) => re.test(n));
  if (hit) return hit[1];
  let h = 0;
  for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK[h % FALLBACK.length]!;
}

export function splitHue(name: string | null | undefined): string {
  return splitTone(name).hue;
}

/**
 * Sets `--tone` / `--tone-ink` for a subtree. Combine with the `tone` class,
 * which derives the readable text colour (`--tone-text`) for the current theme.
 */
export function toneVars(tone: Tone): CSSProperties {
  return { "--tone": tone.hue, "--tone-ink": tone.ink } as CSSProperties;
}

/** An exercise wears the colour of the split it is usually trained in. */
const MUSCLES: Record<string, Tone> = {
  CHEST: RED,
  SHOULDERS: RED,
  TRICEPS: RED,
  BACK: BLUE,
  BICEPS: BLUE,
  FOREARMS: BLUE,
  LEGS: YELLOW,
  GLUTES: YELLOW,
  CALVES: YELLOW,
  CORE: TEAL,
  FULL_BODY: ORANGE,
  CARDIO: PINK,
};

export function muscleTone(group: string): Tone {
  return MUSCLES[group] ?? STEEL;
}
