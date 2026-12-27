"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "@/components/app-link";
import { useSearchParams } from "next/navigation";
import { ChevronDown, Plus, Search, TrendingUp } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { muscleTone, toneVars } from "@/lib/split-hue";
import { ExerciseCard, type ExerciseData } from "./exercise-card";
import { ExerciseFormDialog } from "./exercise-form-dialog";
import { ExerciseDeleteDialog } from "./exercise-delete-dialog";
import { useI18n } from "@/lib/i18n-provider";
import { EQUIPMENT_TYPES, MUSCLE_GROUPS, ROUTES } from "@/lib/constants";
import { saveExerciseCatalog, loadExerciseCatalog } from "@/lib/offline/workout-offline-store";
import { equipmentLabel, muscleGroupLabel } from "@/lib/muscle-group-label";

export function ExerciseList({
  initialExercises,
  initialQuery = "",
}: {
  /** Server-prefetched list matching `initialQuery` — skips the first client fetch. */
  initialExercises?: ExerciseData[];
  initialQuery?: string;
} = {}) {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const [exercises, setExercises] = useState<ExerciseData[]>(initialExercises ?? []);
  const [loading, setLoading] = useState(initialExercises == null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingExercise, setEditingExercise] = useState<ExerciseData | null>(null);
  const [deletingExercise, setDeletingExercise] = useState<ExerciseData | null>(null);

  const loadFromCatalogCache = useCallback(async () => {
    const catalog = await loadExerciseCatalog();
    if (!catalog) { setExercises([]); return; }
    const search = searchParams.get("search")?.toLowerCase() ?? "";
    const muscleGroup = searchParams.get("muscleGroup");
    const equipment = searchParams.get("equipment");
    const filtered = catalog.filter((e) => {
      if (search && !e.name.toLowerCase().includes(search)) return false;
      if (muscleGroup && e.muscleGroup !== muscleGroup) return false;
      if (equipment && e.equipment !== equipment) return false;
      return true;
    });
    setExercises(filtered.map((e) => ({ ...e, notes: null, isCustom: false })));
  }, [searchParams]);

  const fetchExercises = useCallback(async () => {
    // Cache-first, always — paints the last-known (filtered) catalog
    // instantly instead of blocking on the network, then a fresh fetch
    // below quietly replaces it if online.
    await loadFromCatalogCache();
    setLoading(false);

    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    try {
      const params = new URLSearchParams(searchParams.toString());
      const res = await fetch(`/api/exercises?${params.toString()}`);
      if (!res.ok) return;
      const json = await res.json() as { data?: ExerciseData[] };
      const data: ExerciseData[] = json.data ?? [];
      setExercises(data);
      if (!searchParams.has("search") && !searchParams.has("muscleGroup") && !searchParams.has("equipment")) {
        void saveExerciseCatalog(
          data.map((e) => ({ id: e.id, name: e.name, muscleGroup: e.muscleGroup, equipment: e.equipment }))
        );
      }
    } catch {
      // already showing cache (if any) — nothing more to do
    }
  }, [searchParams, loadFromCatalogCache]);

  // Skip the first fetch when the server already provided the matching list.
  const skipNextFetch = useRef(
    initialExercises != null && searchParams.toString() === initialQuery
  );
  useEffect(() => {
    if (skipNextFetch.current) {
      skipNextFetch.current = false;
      return;
    }
    void fetchExercises();
  }, [fetchExercises]);

  // Keep the offline exercise catalog fresh even when the fetch was skipped.
  useEffect(() => {
    if (initialExercises == null || initialQuery !== "") return;
    void saveExerciseCatalog(
      initialExercises.map((e) => ({
        id: e.id, name: e.name, muscleGroup: e.muscleGroup, equipment: e.equipment,
      }))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleEdit(exercise: ExerciseData) { setEditingExercise(exercise); setFormOpen(true); }
  function handleDelete(exercise: ExerciseData) { setDeletingExercise(exercise); }
  function handleFormClose(open: boolean) { setFormOpen(open); if (!open) setEditingExercise(null); }

  const grouped = exercises.reduce<Record<string, ExerciseData[]>>((acc, e) => {
    if (!acc[e.muscleGroup]) acc[e.muscleGroup] = [];
    acc[e.muscleGroup].push(e);
    return acc;
  }, {});

  // Shallow URL update — the list filters via client fetch, so a server
  // round-trip per keystroke/filter click is wasted work. replaceState for
  // typing (no history spam), pushState for discrete filter choices.
  function setParam(key: string, value: string | null, replace = false) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    const url = params.size ? `/exercises?${params}` : "/exercises";
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  }
  const muscle = searchParams.get("muscleGroup");
  const equipment = searchParams.get("equipment");

  return (
    <div>
      <header className="flex items-end justify-between gap-4">
        <h1 className="page-title">{t("exercises.title")}</h1>
        <div className="flex shrink-0 gap-2">
          <Link
            href={ROUTES.exercisesUsage}
            className={buttonVariants({ size: "icon-lg", variant: "outline" })}
            aria-label={t("exercises.usageLink")}
            title={t("exercises.usageLink")}
          >
            <TrendingUp />
          </Link>
          <Button size="icon-lg" onClick={() => setFormOpen(true)} aria-label={t("exercises.newExercise")} title={t("exercises.newExercise")}>
            <Plus />
          </Button>
        </div>
      </header>

      {/* Search and muscle groups stay in reach while the list scrolls (the offsets undo `.page-top`). */}
      <div className="sticky top-[34px] z-10 -mx-4 mt-4 space-y-3 bg-background px-4 py-3 sm:-mx-6 sm:px-6 md:-mx-8 md:px-8 lg:top-[-20px] lg:mx-0 lg:px-0">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-ink2" />
            <Input
              type="search"
              placeholder={t("exercises.searchPlaceholder")}
              aria-label={t("exercises.searchPlaceholder")}
              defaultValue={searchParams.get("search") ?? ""}
              className="!rounded-full pl-12"
              onChange={(e) => setParam("search", e.target.value, true)}
            />
          </div>
          <div className="relative shrink-0">
            <select
              value={equipment ?? ""}
              aria-label={t("exercises.filterEquipment")}
              onChange={(e) => setParam("equipment", e.target.value || null)}
              className="h-13 max-w-36 appearance-none truncate rounded-full border-2 border-transparent bg-[var(--sys-fill)] pr-10 pl-5 font-semibold outline-none focus-visible:border-foreground sm:max-w-none"
            >
              <option value="">{t("exercises.filterEquipment")}</option>
              {EQUIPMENT_TYPES.map((eq) => (
                <option key={eq} value={eq}>
                  {equipmentLabel(t, eq)}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-ink2" />
          </div>
        </div>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
          {[null, ...MUSCLE_GROUPS].map((mg) => (
            <button
              key={mg ?? "all"}
              type="button"
              aria-pressed={muscle === mg}
              onClick={() => setParam("muscleGroup", mg)}
              className="chip"
              style={mg ? toneVars(muscleTone(mg)) : undefined}
              data-all={mg ? undefined : true}
            >
              {mg ? muscleGroupLabel(t, mg) : t("exercises.all")}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="mt-6 grid gap-3 lg:grid-cols-2" aria-hidden>
          {[...Array(8)].map((_, i) => (
            <div key={i} className="skeleton h-16" />
          ))}
        </div>
      ) : exercises.length === 0 ? (
        <div className="mt-8 max-w-md space-y-5">
          <h2 className="section-title">{t("exercises.noExercises")}</h2>
          <p className="text-ink2">{t("exercises.noExercisesHint")}</p>
          <Button size="lg" onClick={() => setFormOpen(true)}>
            <Plus />
            {t("exercises.newExercise")}
          </Button>
        </div>
      ) : (
        <div className="mt-4 space-y-10">
          {Object.entries(grouped)
            .sort(([a], [b]) => muscleGroupLabel(t, a).localeCompare(muscleGroupLabel(t, b)))
            .map(([group, groupExercises]) => (
              <section key={group} className="tone" style={toneVars(muscleTone(group))}>
                <h2 className="flex items-baseline gap-2.5 text-3xl font-extrabold tracking-tight text-tone-text [font-stretch:120%]">
                  {muscleGroupLabel(t, group)}
                  <span className="text-lg font-semibold text-ink3 [font-stretch:100%]">{groupExercises.length}</span>
                </h2>
                <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-x-12 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
                  {groupExercises.map((exercise) => (
                    <ExerciseCard key={exercise.id} exercise={exercise} onEdit={handleEdit} onDelete={handleDelete} />
                  ))}
                </ul>
              </section>
            ))}
        </div>
      )}

      <ExerciseFormDialog
        open={formOpen}
        onOpenChange={handleFormClose}
        exercise={editingExercise}
        onSuccess={fetchExercises}
      />

      <ExerciseDeleteDialog
        exercise={deletingExercise}
        onClose={() => setDeletingExercise(null)}
        onSuccess={fetchExercises}
      />
    </div>
  );
}
