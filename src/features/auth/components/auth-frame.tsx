"use client";

import type { ReactNode } from "react";
import Link from "@/components/app-link";
import { BarbellScene, type ScenePlate } from "@/components/plate/barbell-scene";
import { FitTitle } from "@/components/plate/fit-title";
import { BrandMark } from "@/components/plate/plate";
import { APP_NAME } from "@/lib/constants";
import { splitTone, toneVars } from "@/lib/split-hue";

const plate = (training: string, label: string): ScenePlate => ({
  id: training,
  hue: splitTone(training).hue,
  label,
});

const LOOK = {
  // Coming back: the bar is loaded and the next plate is waiting.
  login: {
    tone: splitTone("pull"),
    plates: [plate("push", "1"), plate("pull", "2"), plate("legs", "3")],
    next: plate("upper", "4"),
  },
  // Starting out: an empty bar and the first plate.
  register: { tone: splitTone("push"), plates: [], next: plate("push", "1") },
};

/** Login and registration: a colour field with the barbell, the form beside or below it. */
export function AuthFrame({
  kind,
  title,
  children,
}: {
  kind: keyof typeof LOOK;
  title: string;
  children: ReactNode;
}) {
  const { tone, plates, next } = LOOK[kind];
  return (
    <main className="auth">
      <section className="field auth-field" data-kind={kind} style={toneVars(tone)}>
        <Link href="/" className="flex w-fit items-center gap-2.5">
          <BrandMark className="h-8 w-8" />
          <span className="text-lg font-bold tracking-tight">{APP_NAME}</span>
        </Link>
        <FitTitle max={120} className="mt-5">
          {title}
        </FitTitle>
        <BarbellScene plates={plates} next={next} label="" />
      </section>
      <div className="auth-form">{children}</div>
    </main>
  );
}
