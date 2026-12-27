"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/layout/back-button";
import { Plate } from "@/components/plate/plate";
import { splitTone, toneVars } from "@/lib/split-hue";
import { DEFAULT_REST_TIMER, ROUTES } from "@/lib/constants";
import { workoutHref } from "@/lib/workout-href";
import { useI18n } from "@/lib/i18n-provider";
import type { WorkoutData } from "@/features/workouts/workout-types";
import {
  distinctQueuedWorkoutIds,
  enqueueWorkoutOp,
  loadWorkoutSnapshot,
  saveWorkoutSnapshot,
} from "@/lib/offline/workout-offline-store";
import { notifyActiveWorkoutChanged } from "@/components/layout/active-workout-banner";
import { WorkoutDetail } from "@/features/workouts/components/workout-detail";

// ── Cached user settings (offline-safe) ─────────────────────────────────────
const SETTINGS_KEY = "fittrack-cached-settings";
type CachedSettings = { weightUnit: "KG" | "LB"; restTimerDefault: number };

function readCachedSettings(): CachedSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return JSON.parse(raw) as CachedSettings;
  } catch {
    /* ignore */
  }
  return { weightUnit: "KG", restTimerDefault: DEFAULT_REST_TIMER };
}

export default function NewWorkoutPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // When set, render WorkoutDetail inline instead of the form
  const [offlineWorkoutId, setOfflineWorkoutId] = useState<string | null>(null);
  // Lazy initializer reads the cached settings during the first render
  // (client-side only — `readCachedSettings` swallows the SSR "localStorage is
  // undefined" and returns the default). Doing it here rather than via a
  // synchronous setState in the mount effect avoids the cascading re-render
  // React 19 flags, and `settings` doesn't affect the initial rendered form so
  // there's no hydration mismatch.
  const [settings, setSettings] = useState<CachedSettings>(readCachedSettings);

  // ── On mount: resume active offline workout + cache settings ────────────
  useEffect(() => {
    // Fetch + cache settings if online
    if (typeof navigator !== "undefined" && navigator.onLine) {
      fetch("/api/settings", { credentials: "include" })
        .then((r) => r.json())
        .then((json: { data?: { weightUnit?: string; restTimerDefault?: number } }) => {
          if (json.data) {
            const s: CachedSettings = {
              weightUnit: (json.data.weightUnit as "KG" | "LB") ?? "KG",
              restTimerDefault: json.data.restTimerDefault ?? DEFAULT_REST_TIMER,
            };
            setSettings(s);
            try {
              localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
            } catch {
              /* ignore */
            }
          }
        })
        .catch(() => {});
    }

    // Check for existing active offline workout → resume it
    void (async () => {
      try {
        const ids = await distinctQueuedWorkoutIds();
        for (const id of ids) {
          const snap = await loadWorkoutSnapshot(id);
          if (snap && !snap.data.completedAt) {
            setOfflineWorkoutId(id);
            return;
          }
        }
      } catch {
        /* ignore */
      }
    })();
  }, []);

  // ── Start offline: save to IndexedDB, show inline ──────────────────────
  const startOffline = useCallback(async () => {
    const trimmed = name.trim();
    const id = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    const data: WorkoutData = {
      id,
      name: trimmed.length ? trimmed : null,
      notes: null,
      startedAt,
      completedAt: null,
      durationSeconds: null,
      planSessionId: null,
      workoutExercises: [],
    };
    await saveWorkoutSnapshot(id, data, true);
    await enqueueWorkoutOp(id, { t: "post_workout", name: data.name, startedAt });
    notifyActiveWorkoutChanged();
    // Render WorkoutDetail inline — stay on /workouts/new (cached by SW)
    setOfflineWorkoutId(id);
  }, [name]);

  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const body: { name?: string; resume: true } = { resume: true };
    const trimmed = name.trim();
    if (trimmed) body.name = trimmed;

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      try {
        await startOffline();
      } catch {
        setError(t("workouts.couldNotStart"));
        setSubmitting(false);
      }
      return;
    }

    try {
      const res = await fetch("/api/workouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(
          typeof json.error === "string" ? json.error : t("workouts.couldNotStart")
        );
        setSubmitting(false);
        return;
      }

      const id = json.data?.id as string | undefined;
      if (id) {
        notifyActiveWorkoutChanged();
        router.push(workoutHref(id));
      } else {
        setError(t("workouts.invalidResponse"));
        setSubmitting(false);
      }
    } catch {
      try {
        await startOffline();
      } catch {
        setError(t("workouts.couldNotStart"));
        setSubmitting(false);
      }
    }
  }

  async function handleStartOfflineClick() {
    setError(null);
    setSubmitting(true);
    try {
      await startOffline();
    } catch {
      setError(t("workouts.couldNotStart"));
      setSubmitting(false);
    }
  }

  // ── Inline offline workout view ────────────────────────────────────────
  if (offlineWorkoutId) {
    return (
      <WorkoutDetail
        workoutId={offlineWorkoutId}
        defaultRestSeconds={settings.restTimerDefault}
        weightUnit={settings.weightUnit}
      />
    );
  }

  const tone = splitTone(name);

  // ── New workout form ───────────────────────────────────────────────────
  return (
    <form
      onSubmit={handleStart}
      className="flex min-h-[calc(100dvh-var(--dock)-var(--docked)-env(safe-area-inset-top,0px)-26px)] max-w-2xl flex-col"
    >
      <BackButton href={ROUTES.workouts} />
      <h1 className="section-title">{t("workouts.newTitle")}</h1>
      {/* The field takes the plate colour of the name while it is typed. */}
      <div className="field new-workout" style={toneVars(tone)}>
        <label htmlFor="workout-name" className="sr-only">
          {t("workouts.name")}
        </label>
        <div className="fit-title fit-title-input" style={{ "--len": Math.max(5, name.length), "--max": "96px" } as CSSProperties}>
          <input
            id="workout-name"
            className="big-field"
            placeholder={t("workouts.nameShort")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            disabled={submitting}
            autoComplete="off"
            enterKeyHint="go"
          />
        </div>
        <Plate tone={{ hue: tone.ink, ink: tone.hue }} className="new-workout-plate" />
      </div>
      {error ? (
        <p role="alert" className="mt-4 font-medium text-destructive">
          {error}
        </p>
      ) : null}
      <div className="mt-auto space-y-2 pt-6">
        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? t("workouts.starting") : t("workouts.begin")}
        </Button>
        {/* Starting already falls back to offline automatically when there's
            no connection; this stays as a quiet manual override. */}
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          disabled={submitting}
          onClick={handleStartOfflineClick}
          title={t("workouts.startOfflineHint")}
        >
          {t("workouts.startOffline")}
        </Button>
      </div>
    </form>
  );
}
