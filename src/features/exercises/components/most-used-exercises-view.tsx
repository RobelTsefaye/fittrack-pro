"use client";

import { useEffect, useState } from "react";
import Link from "@/components/app-link";
import { BackButton } from "@/components/layout/back-button";
import { muscleTone, toneVars } from "@/lib/split-hue";
import { ExerciseHero } from "./exercise-hero";
import { Button, buttonVariants } from "@/components/ui/button";
import { ROUTES, exercisePath } from "@/lib/constants";
import { useI18n } from "@/lib/i18n-provider";
import {
  ExerciseDetailAnalytics,
  type AnalyticsBestPr,
  type AnalyticsHistoryRow,
} from "./exercise-detail-analytics";
import type { ProgressPoint, VolumePoint } from "@/features/exercises/progress-types";
import {
  saveMostUsedExercisesCache,
  loadMostUsedExercisesCache,
  saveExerciseDetailCache,
  loadExerciseDetailCache,
} from "@/lib/offline/screen-caches";

type UsageRow = {
  exercise: {
    id: string;
    name: string;
    muscleGroup: string;
    equipment: string;
  };
  setCount: number;
  workoutCount: number;
  lastUsed: string;
};


interface MostUsedExercisesViewProps {
  weightUnit: "KG" | "LB";
}

type ExerciseHistoryPayload = {
  exercise: { name: string; muscleGroup: string; equipment: string };
  history: AnalyticsHistoryRow[];
  progressBySession: ProgressPoint[];
  volumeBySession: VolumePoint[];
  bestPersonalRecord: AnalyticsBestPr | null;
};

export function MostUsedExercisesView({ weightUnit }: MostUsedExercisesViewProps) {
  const { t } = useI18n();
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [usageLoading, setUsageLoading] = useState(true);
  // Distinguishes "fetch failed" from "no usage data yet" — otherwise a
  // network error/500 renders the "no exercises used" empty state to a user
  // with plenty of history. Bumping `usageReload` re-runs the fetch effect.
  const [usageError, setUsageError] = useState(false);
  const [usageReload, setUsageReload] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Which exercise the currently-loaded history belongs to. `histLoading` is
  // derived from this rather than being its own state toggled inside the
  // fetch effect — setting a loading flag synchronously in an effect trips
  // React 19's set-state-in-effect rule, whereas a render-time derivation
  // (selected ≠ loaded) shows the spinner immediately with no extra render.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  // Set when loading the *current* selection failed. Without it, the stale
  // meta/history of the previously selected exercise would render under the
  // new selection's identity (its counts and "open full" link) — mixed data.
  const [histError, setHistError] = useState(false);
  const [histReload, setHistReload] = useState(0);
  const [history, setHistory] = useState<AnalyticsHistoryRow[]>([]);
  const [progressBySession, setProgressBySession] = useState<ProgressPoint[]>([]);
  const [volumeBySession, setVolumeBySession] = useState<VolumePoint[]>([]);
  const [bestPr, setBestPr] = useState<AnalyticsBestPr | null>(null);
  const [meta, setMeta] = useState<{
    name: string;
    muscleGroup: string;
    equipment: string;
  } | null>(null);

  // Cache-first (project-docs/instant-load-roadmap.md Phase B): paint the
  // last-known usage list immediately, then silently refresh in the
  // background. Only the "no cache at all" path shows a loading/error state.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cached = await loadMostUsedExercisesCache<UsageRow[]>();
      if (cancelled) return;
      if (cached) {
        setUsage(cached);
        setUsageError(false);
        setUsageLoading(false);
        if (cached.length > 0) {
          setSelectedId((prev) => prev ?? cached[0].exercise.id);
        }
      }

      try {
        const res = await fetch("/api/exercises/most-used");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (cancelled) return;
        const list = (json.data ?? []) as UsageRow[];
        setUsage(list);
        setUsageError(false);
        if (list.length > 0) {
          setSelectedId((prev) => prev ?? list[0].exercise.id);
        }
        void saveMostUsedExercisesCache(list);
      } catch {
        if (!cancelled && !cached) setUsageError(true);
      } finally {
        if (!cancelled) setUsageLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [usageReload]);

  const histLoading = selectedId != null && selectedId !== loadedId;

  // Cache-first (project-docs/instant-load-roadmap.md Phase B), same
  // exerciseDetailCache exercise-detail-view.tsx writes to — a plain click
  // through from here can already be warm. `loadedId` is set as soon as
  // *anything* (cache or fresh) renders, so the derived `histLoading` clears
  // immediately on a cache hit instead of waiting on the network.
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    (async () => {
      const applyPayload = (d: ExerciseHistoryPayload) => {
        setMeta({
          name: d.exercise.name,
          muscleGroup: d.exercise.muscleGroup,
          equipment: d.exercise.equipment,
        });
        setHistory(d.history ?? []);
        setProgressBySession(d.progressBySession ?? []);
        setVolumeBySession(d.volumeBySession ?? []);
        setBestPr(d.bestPersonalRecord ?? null);
      };

      const cached = await loadExerciseDetailCache<ExerciseHistoryPayload>(selectedId);
      if (cancelled) return;
      if (cached) {
        applyPayload(cached);
        setHistError(false);
        setLoadedId(selectedId);
      }

      try {
        const res = await fetch(`/api/exercises/${selectedId}/history`);
        if (cancelled) return;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (cancelled) return;
        const d = json.data as ExerciseHistoryPayload;
        applyPayload(d);
        setHistError(false);
        void saveExerciseDetailCache(selectedId, d);
      } catch {
        if (!cancelled && !cached) setHistError(true);
      } finally {
        if (!cancelled) setLoadedId(selectedId);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedId, histReload]);

  const selectedUsage = usage.find((u) => u.exercise.id === selectedId);

  const mostSets = Math.max(1, ...usage.map((u) => u.setCount));
  const detailSkeleton = (
    <div className="space-y-4" aria-hidden>
      <div className="skeleton h-[28rem] !rounded-[36px]" />
      <div className="skeleton h-72" />
    </div>
  );

  return (
    <div>
      <BackButton href={ROUTES.exercises} />
      <h1 className="page-title">{t("exercises.mostUsedTitle")}</h1>

      {usageLoading ? (
        <div className="mt-8">{detailSkeleton}</div>
      ) : usageError ? (
        <div className="mt-8 space-y-5">
          <p className="section-title max-w-md">{t("common.loadFailed")}</p>
          <Button
            size="lg"
            onClick={() => {
              setUsageError(false);
              setUsageLoading(true);
              setUsageReload((k) => k + 1);
            }}
          >
            {t("common.retry")}
          </Button>
        </div>
      ) : usage.length === 0 ? (
        <p className="mt-6 max-w-prose text-lg text-ink2">{t("exercises.mostUsedEmpty")}</p>
      ) : (
        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start lg:gap-8">
          {/* A strip to swipe on the phone, a ranking with bars next to the details from lg. */}
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:sticky lg:top-0 lg:mx-0 lg:max-h-[calc(100dvh-3rem)] lg:flex-col lg:gap-1 lg:overflow-x-hidden lg:overflow-y-auto lg:px-0">
            {usage.map((row) => (
              <button
                key={row.exercise.id}
                type="button"
                aria-pressed={row.exercise.id === selectedId}
                onClick={() => setSelectedId(row.exercise.id)}
                className="tone relative shrink-0 overflow-hidden rounded-[20px] bg-card px-4 py-3 text-left transition-colors aria-pressed:bg-tone aria-pressed:text-tone-ink lg:bg-transparent lg:hover:bg-card"
                style={toneVars(muscleTone(row.exercise.muscleGroup))}
              >
                <span className="block truncate font-bold tracking-tight">{row.exercise.name}</span>
                <span className="block text-sm opacity-80">{t("exercises.mostUsedSets", { count: row.setCount })}</span>
                <span
                  aria-hidden
                  className="mt-2 hidden h-1.5 rounded-full bg-tone lg:block [[aria-pressed=true]>&]:bg-tone-ink"
                  style={{ width: `${(row.setCount / mostSets) * 100}%` }}
                />
              </button>
            ))}
          </div>

          <div className="min-w-0">
            {/* The error comes before the details: `meta` may still hold the previously selected
                exercise's data, which would show exercise A's charts under exercise B's name. */}
            {histError && !histLoading ? (
              <div className="space-y-5">
                <p className="section-title max-w-md">{t("common.loadFailed")}</p>
                <Button
                  size="lg"
                  onClick={() => {
                    setHistError(false);
                    setLoadedId(null);
                    setHistReload((k) => k + 1);
                  }}
                >
                  {t("common.retry")}
                </Button>
              </div>
            ) : histLoading || !meta ? (
              detailSkeleton
            ) : (
              <div key={loadedId} className="tone page-in space-y-4" style={toneVars(muscleTone(meta.muscleGroup))}>
                <ExerciseHero
                  as="h2"
                  name={meta.name}
                  muscleGroup={meta.muscleGroup}
                  equipment={meta.equipment}
                  weightUnit={weightUnit}
                  bestPr={bestPr}
                  progress={progressBySession}
                  note={
                    selectedUsage
                      ? `${t("exercises.mostUsedSets", { count: selectedUsage.setCount })}, ${t("exercises.mostUsedWorkouts", { count: selectedUsage.workoutCount })}`
                      : undefined
                  }
                />
                <ExerciseDetailAnalytics
                  weightUnit={weightUnit}
                  bestPr={bestPr}
                  volumeBySession={volumeBySession}
                  history={history}
                />
                <Link href={exercisePath(selectedId!)} className={buttonVariants({ variant: "outline" })}>
                  {t("exercises.usageOpenFull")}
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
