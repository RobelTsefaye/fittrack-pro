"use client";

import { Pause, Play, X } from "lucide-react";
import type { RestTimerApi } from "../rest-timer-context";
import { useI18n } from "@/lib/i18n-provider";
import { cn } from "@/lib/utils";

interface RestTimerBarProps {
  timer: RestTimerApi;
}

const STEP = 10;
const RING_RADIUS = 13;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** Small circular countdown ring, filled by `progress` (0–100). */
function ProgressRing({ progress }: { progress: number }) {
  return (
    <svg viewBox="0 0 32 32" className="h-9 w-9 shrink-0 -rotate-90" aria-hidden>
      <circle cx="16" cy="16" r={RING_RADIUS} fill="none" strokeWidth="4" className="stroke-current opacity-20" />
      <circle
        cx="16"
        cy="16"
        r={RING_RADIUS}
        fill="none"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={RING_CIRCUMFERENCE}
        strokeDashoffset={RING_CIRCUMFERENCE * (1 - Math.min(100, Math.max(0, progress)) / 100)}
        className="stroke-current transition-[stroke-dashoffset] duration-1000 ease-linear"
      />
    </svg>
  );
}

/**
 * The rest between two sets: a bar docked above the tab bar, in thumb reach, with
 * every control one tap away. When the rest is over, one tap clears it.
 */
export function RestTimerBar({ timer }: RestTimerBarProps) {
  const { t } = useI18n();
  if (!timer.isRestActive) return null;

  const minutes = Math.floor(timer.remaining / 60);
  const seconds = timer.remaining % 60;
  const display = `${minutes}:${String(seconds).padStart(2, "0")}`;

  if (timer.remaining === 0) {
    return (
      <div className="rest-bar" role="status">
        <button
          type="button"
          onClick={timer.stop}
          aria-label={t("workouts.restTimerDismiss")}
          className="flex flex-1 items-center gap-3 rounded-full pr-3 text-left"
        >
          <ProgressRing progress={100} />
          <span className="font-display flex-1 text-xl font-extrabold">{t("workouts.restDone")}</span>
          <X className="h-5 w-5" />
        </button>
      </div>
    );
  }

  return (
    <div className="rest-bar" role="group" aria-label={t("workouts.restTimerTitle")}>
      <ProgressRing progress={timer.progress} />
      <span
        role="timer"
        className={cn("font-display min-w-0 flex-1 text-2xl leading-none font-extrabold", !timer.isRunning && "opacity-60")}
      >
        {display}
      </span>
      <button type="button" className="rest-btn" onClick={() => timer.adjustTime(-STEP)} aria-label={t("workouts.restTimerSkipForward")}>
        −{STEP}
      </button>
      <button type="button" className="rest-btn" onClick={() => timer.adjustTime(STEP)} aria-label={t("workouts.restTimerRewind")}>
        +{STEP}
      </button>
      <button
        type="button"
        className="rest-btn"
        onClick={timer.isRunning ? timer.pause : timer.resume}
        aria-label={timer.isRunning ? t("workouts.restTimerPause") : t("workouts.restTimerResume")}
      >
        {timer.isRunning ? <Pause className="h-5 w-5" fill="currentColor" /> : <Play className="h-5 w-5" fill="currentColor" />}
      </button>
      <button type="button" className="rest-btn" onClick={timer.stop} aria-label={t("workouts.restTimerDismiss")}>
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}
