"use client";

import { useState, useEffect } from "react";
import Link from "@/components/app-link";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import { Search, Plus, ExternalLink } from "lucide-react";
import { MUSCLE_GROUPS, exercisePath } from "@/lib/constants";
import { useI18n } from "@/lib/i18n-provider";
import { equipmentLabel, muscleGroupLabel } from "@/lib/muscle-group-label";
import { muscleTone, toneVars } from "@/lib/split-hue";
import { loadExerciseCatalog, saveExerciseCatalog } from "@/lib/offline/workout-offline-store";

export type ExercisePickerExercise = {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
};

function filterExercises(list: ExercisePickerExercise[], search: string, muscleGroup: string) {
  let out = list;
  if (muscleGroup) out = out.filter((e) => e.muscleGroup === muscleGroup);
  const q = search.trim().toLowerCase();
  if (q) out = out.filter((e) => e.name.toLowerCase().includes(q));
  return out;
}

interface ExercisePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (exercise: ExercisePickerExercise) => void;
  loading?: boolean;
}

export function ExercisePickerDialog({
  open,
  onOpenChange,
  onSelect,
  loading,
}: ExercisePickerDialogProps) {
  const { t } = useI18n();
  const [exercises, setExercises] = useState<ExercisePickerExercise[]>([]);
  const [search, setSearch] = useState("");
  const [muscleGroup, setMuscleGroup] = useState("");
  const [fetching, setFetching] = useState(false);
  const [offlineMode, setOfflineMode] = useState(
    () => typeof navigator !== "undefined" && !navigator.onLine
  );

  useEffect(() => {
    const on = () => setOfflineMode(false);
    const off = () => setOfflineMode(true);
    if (typeof window !== "undefined") {
      setOfflineMode(!navigator.onLine);
      window.addEventListener("online", on);
      window.addEventListener("offline", off);
    }
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    if (offlineMode) {
      let cancelled = false;
      void (async () => {
        setFetching(true);
        const cat = await loadExerciseCatalog();
        if (cancelled) return;
        const list = cat ?? [];
        setExercises(filterExercises(list, search, muscleGroup));
        setFetching(false);
      })();
      return () => {
        cancelled = true;
      };
    }

    const controller = new AbortController();

    async function load() {
      setFetching(true);
      try {
        const params = new URLSearchParams();
        if (search) params.set("search", search);
        if (muscleGroup) params.set("muscleGroup", muscleGroup);

        const res = await fetch(`/api/exercises?${params}`, {
          credentials: "include",
          signal: controller.signal,
        });
        if (res.ok) {
          const json = (await res.json()) as { data: ExercisePickerExercise[] };
          setExercises(json.data);
          await saveExerciseCatalog(json.data);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      } finally {
        setFetching(false);
      }
    }

    const timeout = setTimeout(() => void load(), 300);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [open, search, muscleGroup, offlineMode]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92dvh] flex-col !pb-0 sm:h-[min(80dvh,48rem)] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("exercises.addExerciseDialogTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{t("exercises.addExerciseDialogDesc")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-ink2" />
            <Input
              type="search"
              placeholder={t("exercises.searchPlaceholder")}
              aria-label={t("exercises.searchPlaceholder")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="!rounded-full pl-12"
            />
          </div>

          <div className="no-scrollbar -mx-6 flex gap-2 overflow-x-auto px-6">
            <button type="button" className="chip" data-all aria-pressed={!muscleGroup} onClick={() => setMuscleGroup("")}>
              {t("exercises.all")}
            </button>
            {MUSCLE_GROUPS.map((mg) => (
              <button
                key={mg}
                type="button"
                className="chip"
                style={toneVars(muscleTone(mg))}
                aria-pressed={muscleGroup === mg}
                onClick={() => setMuscleGroup(mg === muscleGroup ? "" : mg)}
              >
                {muscleGroupLabel(t, mg)}
              </button>
            ))}
          </div>
        </div>

        <div className="-mx-6 min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
          {fetching && exercises.length === 0 ? (
            <div className="space-y-2" aria-hidden>
              {[...Array(7)].map((_, i) => (
                <div key={i} className="skeleton h-16 !bg-raised" />
              ))}
            </div>
          ) : exercises.length === 0 ? (
            <p className="py-8 text-ink2">
              {offlineMode ? t("exercises.offlinePickerNoCache") : t("exercises.noSearchResults")}
            </p>
          ) : (
            <ul className={fetching ? "opacity-60 transition-opacity" : "transition-opacity"}>
              {exercises.map((exercise) => (
                <li key={exercise.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSelect(exercise)}
                    disabled={loading}
                    className="group flex min-h-16 min-w-0 flex-1 items-center gap-3.5 text-left disabled:opacity-50"
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-tone text-tone-ink transition-transform duration-300 ease-[var(--ease-out)] group-hover:rotate-90"
                      style={toneVars(muscleTone(exercise.muscleGroup))}
                    >
                      <Plus className="h-5 w-5" strokeWidth={2.6} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold tracking-tight">{exercise.name}</span>
                      <span className="block truncate text-sm text-ink2">
                        {muscleGroupLabel(t, exercise.muscleGroup)}, {equipmentLabel(t, exercise.equipment)}
                      </span>
                    </span>
                  </button>
                  <Link
                    href={exercisePath(exercise.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({ variant: "ghost", size: "icon" })}
                    title={t("exercises.pickerOpenDetail")}
                    aria-label={t("exercises.pickerOpenDetail")}
                  >
                    <ExternalLink className="!size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
