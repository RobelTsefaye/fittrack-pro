"use client";

import { useEffect, useState } from "react";
import Link from "@/components/app-link";
import { ArrowLeft } from "lucide-react";
import { BackButton } from "@/components/layout/back-button";
import { muscleTone, toneVars } from "@/lib/split-hue";
import { ExerciseHero } from "./exercise-hero";
import { ROUTES } from "@/lib/constants";
import { useI18n } from "@/lib/i18n-provider";
import { saveExerciseDetailCache, loadExerciseDetailCache } from "@/lib/offline/screen-caches";
import {
  ExerciseDetailAnalytics,
  type AnalyticsBestPr,
  type AnalyticsHistoryRow,
} from "./exercise-detail-analytics";
import type { ProgressPoint, VolumePoint } from "@/features/exercises/progress-types";


interface ExerciseDetailViewProps {
  exerciseId: string;
  weightUnit: "KG" | "LB";
}

type ExerciseHistoryPayload = {
  exercise: { name: string; muscleGroup: string; equipment: string };
  history: AnalyticsHistoryRow[];
  progressBySession: ProgressPoint[];
  volumeBySession: VolumePoint[];
  bestPersonalRecord: AnalyticsBestPr | null;
};

export function ExerciseDetailView({ exerciseId, weightUnit }: ExerciseDetailViewProps) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [muscleGroup, setMuscleGroup] = useState("");
  const [equipment, setEquipment] = useState("");
  const [history, setHistory] = useState<AnalyticsHistoryRow[]>([]);
  const [progressBySession, setProgressBySession] = useState<ProgressPoint[]>([]);
  const [volumeBySession, setVolumeBySession] = useState<VolumePoint[]>([]);
  const [bestPr, setBestPr] = useState<AnalyticsBestPr | null>(null);

  // Cache-first (project-docs/instant-load-roadmap.md Phase B): paint the
  // last-known payload immediately on mount, then silently refresh from the
  // network in the background. Only shows the skeleton/error state when
  // there's truly nothing cached yet. Re-runs when the exercise or locale
  // changes; a cancel flag drops results from a superseded fetch.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const applyPayload = (d: ExerciseHistoryPayload) => {
        setName(d.exercise.name);
        setMuscleGroup(d.exercise.muscleGroup);
        setEquipment(d.exercise.equipment);
        setHistory(d.history ?? []);
        setProgressBySession(d.progressBySession ?? []);
        setVolumeBySession(d.volumeBySession ?? []);
        setBestPr(d.bestPersonalRecord ?? null);
      };

      const cached = await loadExerciseDetailCache<ExerciseHistoryPayload>(exerciseId);
      if (cancelled) return;
      if (cached) {
        applyPayload(cached);
        setError(null);
        setLoading(false);
      }

      try {
        const res = await fetch(`/api/exercises/${exerciseId}/history`);
        if (cancelled) return;
        if (res.status === 404) {
          if (!cached) setError(t("exercises.notFound"));
          return;
        }
        if (!res.ok) {
          if (!cached) setError(t("exercises.loadFailed"));
          return;
        }
        const json = await res.json();
        if (cancelled) return;
        const d = json.data as ExerciseHistoryPayload;
        setError(null);
        applyPayload(d);
        void saveExerciseDetailCache(exerciseId, d);
      } catch {
        if (!cancelled && !cached) setError(t("exercises.loadFailed"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [exerciseId, t]);

  if (loading) {
    return (
      <div className="space-y-4" aria-hidden>
        <div className="skeleton -mx-2 h-[30rem] !rounded-[36px] lg:mx-0" />
        <div className="skeleton h-72" />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <BackButton href={ROUTES.exercises} />
        <h1 className="section-title">{error}</h1>
      </div>
    );
  }

  return (
    <div className="tone space-y-4" style={toneVars(muscleTone(muscleGroup))}>
      <ExerciseHero
        name={name}
        muscleGroup={muscleGroup}
        equipment={equipment}
        weightUnit={weightUnit}
        bestPr={bestPr}
        progress={progressBySession}
        actions={
          <Link href={ROUTES.exercises} className="field-btn" data-icon aria-label={t("exercises.detailBack")}>
            <ArrowLeft className="h-5 w-5" />
          </Link>
        }
      />
      <ExerciseDetailAnalytics
        weightUnit={weightUnit}
        bestPr={bestPr}
        volumeBySession={volumeBySession}
        history={history}
      />
    </div>
  );
}
