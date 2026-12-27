"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/app-link";
import { BarbellScene, type ScenePlate } from "@/components/plate/barbell-scene";
import { FitTitle } from "@/components/plate/fit-title";
import { LoadedSide } from "@/components/plate/loaded-side";
import { BarbellSide, BrandMark } from "@/components/plate/plate";
import { APP_NAME } from "@/lib/constants";
import { LOCALE_COOKIE } from "@/lib/i18n-config";
import type { UiLocale } from "@/lib/i18n-config";
import { useI18n } from "@/lib/i18n-provider";
import { STEEL, splitTone, toneVars } from "@/lib/split-hue";

// Defined at module scope so the DOM mutation (document.cookie) isn't inside a
// component/hook body, which the React Compiler's immutability rule forbids.
function applyLocale(l: UiLocale) {
  document.cookie = `${LOCALE_COOKIE}=${l};path=/;max-age=31536000;SameSite=Lax`;
  window.location.reload();
}

const TRAININGS = ["push", "pull", "legs", "upper", "cardio"] as const;
type Training = (typeof TRAININGS)[number];

/** A sleeve holds a week; one more and the first plate comes off. */
const MAX_PLATES = 7;
const OPENING: Training[] = ["push", "pull", "legs"];
const OPENING_BEAT_MS = 1100;

/** The bar loads itself with three trainings, then the visitor carries on. */
function useLoading() {
  const [log, setLog] = useState<Array<{ id: number; training: Training }>>([]);
  const count = useRef(0);
  const touched = useRef(false);

  function add(training: Training) {
    count.current += 1;
    const id = count.current;
    setLog((l) => [...l, { id, training }].slice(-MAX_PLATES));
  }

  useEffect(() => {
    const timers = OPENING.map((training, i) =>
      setTimeout(() => {
        if (!touched.current) add(training);
      }, 500 + i * OPENING_BEAT_MS),
    );
    return () => timers.forEach(clearTimeout);
  }, []);

  return {
    log,
    press(training: Training) {
      touched.current = true;
      add(training);
    },
  };
}

function Hero() {
  const { t } = useI18n();
  const { log, press } = useLoading();
  const last = log.at(-1)?.training ?? "push";
  const plates: ScenePlate[] = log.map(({ id, training }) => ({
    id: String(id),
    hue: splitTone(training).hue,
    label: String(id),
  }));

  return (
    <section className="field landing-hero" style={toneVars(splitTone(last))}>
      <header className="flex items-center gap-2.5">
        <BrandMark className="h-8 w-8" />
        <span className="text-lg font-bold tracking-tight">{APP_NAME}</span>
        <Link href="/login" className="field-btn ml-auto">
          {t("landing.signIn")}
        </Link>
      </header>

      <div className="landing-copy">
        <FitTitle max={168}>{t("landing.headline")}</FitTitle>
        <p className="mt-4 max-w-[34ch] text-[1.125rem] font-semibold leading-snug md:text-[1.375rem]">
          {t("landing.tagline")}
        </p>
      </div>

      <BarbellScene plates={plates} label={t("landing.scene", { count: plates.length })} />

      <div className="landing-foot">
        <div role="group" aria-label={t("landing.pick")} className="landing-picks">
          {TRAININGS.map((training) => (
            <button key={training} type="button" className="field-btn" onClick={() => press(training)}>
              {t(`landing.trainings.${training}`)}
            </button>
          ))}
        </div>
        <Link href="/register" className="field-btn" data-solid data-main>
          {t("landing.getStarted")}
        </Link>
      </div>
    </section>
  );
}

function Statement({
  tone,
  title,
  text,
  className,
  children,
}: {
  tone: ReturnType<typeof splitTone>;
  title: string;
  text: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`field landing-statement ${className ?? ""}`} style={toneVars(tone)}>
      <div>
        <FitTitle as="h2" max={76}>
          {title}
        </FitTitle>
        <p className="mt-3 max-w-[40ch] text-[1.0625rem] font-medium leading-snug">{text}</p>
      </div>
      <div className="mt-auto pt-10">{children}</div>
    </section>
  );
}

const CURVE = "M0 118 C40 112 58 96 92 98 S150 74 184 78 S246 48 276 52 S340 20 400 8";

export function LandingView() {
  const { t, locale } = useI18n();

  return (
    <main className="landing">
      <Hero />

      <div className="landing-grid">
        <Statement
          tone={STEEL}
          title={t("landing.featureWorkoutsTitle")}
          text={t("landing.featureWorkoutsDesc")}
          className="md:col-span-7"
        >
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
            <p className="font-display text-[clamp(3rem,13vw,6rem)] font-extrabold leading-none">
              100 <span className="text-[0.45em]">kg</span> × 8
            </p>
            <div className="loaded-on-field w-56">
              <LoadedSide target={100} unit="KG" className="h-24" />
            </div>
          </div>
        </Statement>

        <Statement
          tone={splitTone("pull")}
          title={t("landing.featureProgressTitle")}
          text={t("landing.featureProgressDesc")}
          className="md:col-span-5"
        >
          <svg viewBox="0 0 400 126" className="w-full overflow-visible" aria-hidden>
            <path d={CURVE} pathLength={1} className="chart-line" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
            <circle cx="400" cy="8" r="11" fill="currentColor" />
          </svg>
        </Statement>

        <Statement
          tone={splitTone("legs")}
          title={t("landing.featureOfflineTitle")}
          text={t("landing.featureOfflineDesc")}
          className="md:col-span-5"
        >
          <BarbellSide
            className="!h-24"
            plates={[1, 1, 1, 0, 0].map((fill, i) => ({ key: String(i), hue: "#0b0c0f", fill }))}
          />
        </Statement>

        <Statement
          tone={splitTone("cardio")}
          title={t("landing.featureAiTitle")}
          text={t("landing.featureAiDesc")}
          className="md:col-span-7"
        >
          <p className="ml-auto w-fit max-w-[26ch] rounded-[26px] rounded-br-[8px] bg-[#0b0c0f] px-5 py-4 text-[1.1875rem] font-semibold leading-snug text-white">
            {t("landing.aiQuestion")}
          </p>
        </Statement>
      </div>

      <footer className="landing-footer">
        <p className="mr-auto text-ink2">{t("landing.footer")}</p>
        {(["de", "en"] as UiLocale[]).map((l) => (
          <button
            key={l}
            type="button"
            className="chip"
            data-all
            aria-pressed={locale === l}
            onClick={() => applyLocale(l)}
          >
            {l === "en" ? "English" : "Deutsch"}
          </button>
        ))}
      </footer>
    </main>
  );
}
