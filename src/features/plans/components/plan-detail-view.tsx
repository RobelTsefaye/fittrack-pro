"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "@/components/app-link";
import { useRouter } from "next/navigation";
import { planHref, workoutHref } from "@/lib/workout-href";
import { ArrowRightLeft, GripVertical, MoreHorizontal, Plus, Trash2, Play } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROUTES, exercisePath } from "@/lib/constants";
import { notifyActiveWorkoutChanged } from "@/components/layout/active-workout-banner";
import { loadPlanDetailCache, savePlanDetailCache } from "@/lib/offline/screen-caches";
import { startPlanSessionOffline } from "@/lib/offline/plan-session-offline";
import { useI18n } from "@/lib/i18n-provider";
import { toast } from "sonner";
import { ExercisePickerDialog } from "@/features/workouts/components/exercise-picker-dialog";
import { splitTone, toneVars } from "@/lib/split-hue";
import { FitTitle } from "@/components/plate/fit-title";
import { BackButton } from "@/components/layout/back-button";

type ExerciseRef = {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
};

type Pse = {
  id: string;
  exerciseId: string;
  order: number;
  targetSets: number;
  repMin?: number | null;
  repMax?: number | null;
  restSeconds?: number | null;
  exercise: ExerciseRef;
};

type PsePatch = {
  targetSets?: number;
  repMin?: number | null;
  repMax?: number | null;
  restSeconds?: number | null;
};

const REST_OPTIONS = [60, 90, 120, 150, 180, 240, 300] as const;

function formatRest(seconds: number) {
  return seconds % 60 === 0 ? `${seconds / 60} min` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} min`;
}

/** "" → null, otherwise an int in [1, 100] (undefined when invalid). */
function parseReps(value: string): number | null | undefined {
  if (value.trim() === "") return null;
  const n = parseInt(value, 10);
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : undefined;
}

type PlanSession = {
  id: string;
  name: string;
  order: number;
  notes: string | null;
  exercises: Pse[];
  /** Fixed weekdays, 0 = Monday … 6 = Sunday. */
  weekdays?: number[];
  /** Offer cardio (indoor run/bike, elliptical on the Watch) once this day is finished. */
  cardioAfter?: boolean;
};

const WEEKDAY_KEYS = ["weekdayMon", "weekdayTue", "weekdayWed", "weekdayThu", "weekdayFri", "weekdaySat", "weekdaySun"] as const;

type PlanDetail = {
  id: string;
  name: string;
  description: string | null;
  sessions: PlanSession[];
};

// ── Sortable exercise row ────────────────────────────────────────────────────

interface SortablePseRowProps {
  pse: Pse;
  onRemove: (pseId: string) => void;
  onUpdatePse: (pseId: string, patch: PsePatch) => void;
  targetSetsLabel: string;
}

function SortablePseRow({
  pse,
  onRemove,
  onUpdatePse,
  targetSetsLabel,
}: SortablePseRowProps) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: pse.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <li ref={setNodeRef} style={style} className="py-3">
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="-ml-2 flex h-11 w-8 shrink-0 cursor-grab touch-none items-center justify-center text-ink3 hover:text-foreground active:cursor-grabbing"
          aria-label={t("plans.reorderExercise")}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-5 w-5" />
        </button>
        <Link
          href={exercisePath(pse.exerciseId)}
          className="min-w-0 flex-1 text-[1.0625rem] leading-tight font-bold tracking-tight underline-offset-4 hover:underline"
        >
          {pse.exercise.name}
        </Link>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-mr-2 shrink-0 text-ink3 hover:text-destructive"
          onClick={() => onRemove(pse.id)}
          aria-label={t("plans.removeExercise")}
        >
          <Trash2 className="!size-4" />
        </Button>
      </div>
      <div className="mt-1 grid grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,1fr)] gap-2 pl-7 text-sm text-ink2">
        <label>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={20}
            className="quiet-field no-spin w-full text-foreground"
            defaultValue={pse.targetSets}
            key={`${pse.id}-${pse.targetSets}`}
            onBlur={(e) => {
              const n = parseInt(e.target.value, 10);
              if (n !== pse.targetSets && n >= 1 && n <= 20) onUpdatePse(pse.id, { targetSets: n });
            }}
          />
          <span className="mt-1 block text-center">{targetSetsLabel}</span>
        </label>
        <div title={t("plans.repRangeHint")}>
          <div className="quiet-field flex items-center justify-center focus-within:border-foreground">
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              placeholder="–"
              aria-label={t("plans.repMin")}
              className="no-spin h-full w-0 flex-1 bg-transparent text-center text-foreground outline-none"
              defaultValue={pse.repMin ?? ""}
              key={`${pse.id}-min-${pse.repMin}`}
              onBlur={(e) => {
                const v = parseReps(e.target.value);
                if (v !== undefined && v !== (pse.repMin ?? null)) onUpdatePse(pse.id, { repMin: v });
              }}
            />
            <span aria-hidden>–</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              placeholder="–"
              aria-label={t("plans.repMax")}
              className="no-spin h-full w-0 flex-1 bg-transparent text-center text-foreground outline-none"
              defaultValue={pse.repMax ?? ""}
              key={`${pse.id}-max-${pse.repMax}`}
              onBlur={(e) => {
                const v = parseReps(e.target.value);
                if (v !== undefined && v !== (pse.repMax ?? null)) onUpdatePse(pse.id, { repMax: v });
              }}
            />
          </div>
          <span className="mt-1 block text-center">{t("plans.repRange")}</span>
        </div>
        <label>
          <select
            className="quiet-field w-full appearance-none px-2 text-foreground"
            value={pse.restSeconds ?? ""}
            onChange={(e) =>
              onUpdatePse(pse.id, { restSeconds: e.target.value === "" ? null : Number(e.target.value) })
            }
          >
            <option value="">{t("plans.restDefault")}</option>
            {REST_OPTIONS.map((sec) => (
              <option key={sec} value={sec}>
                {formatRest(sec)}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-center">{t("plans.rest")}</span>
        </label>
      </div>
    </li>
  );
}

// ── Sortable session card ────────────────────────────────────────────────────

interface SortableSessionCardProps {
  s: PlanSession;
  pseIds: string[];
  exerciseSensors: ReturnType<typeof useSensors>;
  startingId: string | null;
  onStart: (sessionId: string) => void;
  onPickExercise: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  /** The user's other plans, for "move this day to …". */
  otherPlans: { id: string; name: string }[];
  onMoveSession: (sessionId: string, planId: string) => void;
  onSetWeekdays: (sessionId: string, weekdays: number[]) => void;
  onSetCardioAfter: (sessionId: string, cardioAfter: boolean) => void;
  onRemovePse: (pseId: string) => void;
  onUpdatePse: (pseId: string, patch: PsePatch) => void;
  onExerciseDragEnd: (sessionId: string, event: DragEndEvent) => void;
  t: (key: string) => string;
}

function SortableSessionCard({
  s,
  pseIds,
  exerciseSensors,
  startingId,
  onStart,
  onPickExercise,
  onDeleteSession,
  otherPlans,
  onMoveSession,
  onSetWeekdays,
  onSetCardioAfter,
  onRemovePse,
  onUpdatePse,
  onExerciseDragEnd,
  t,
}: SortableSessionCardProps) {
  const days = s.weekdays ?? [];
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: s.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    position: "relative",
    zIndex: isDragging ? 10 : undefined,
  };

  const byId = new Map(s.exercises.map((p) => [p.id, p]));

  return (
    <li ref={setNodeRef} style={style} className="overflow-hidden rounded-[32px] bg-card">
      <div className="field !rounded-none p-5 sm:p-8" style={toneVars(splitTone(s.name))}>
        <div className="flex items-start gap-2">
          <button
            type="button"
            className="-ml-2 flex h-11 w-8 shrink-0 cursor-grab touch-none items-center justify-center opacity-60 hover:opacity-100 active:cursor-grabbing"
            aria-label={t("plans.reorderDay")}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-5 w-5" />
          </button>
          <FitTitle as="h3" max={84} className="min-w-0 flex-1">
            {s.name}
          </FitTitle>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<button type="button" className="field-btn shrink-0" data-icon aria-label={t("plans.dayActions")} />}
            >
              <MoreHorizontal className="h-5 w-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              {otherPlans.map((p) => (
                <DropdownMenuItem key={p.id} onClick={() => onMoveSession(s.id, p.id)}>
                  <ArrowRightLeft className="mr-1 h-4 w-4" />
                  {t("plans.moveTo")} {p.name}
                </DropdownMenuItem>
              ))}
              {otherPlans.length ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem variant="destructive" onClick={() => onDeleteSession(s.id)}>
                <Trash2 className="mr-1 h-4 w-4" />
                {t("plans.removeDay")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Bound to weekdays: the workouts page then offers this day to start on those days. */}
        <div className="mt-6 flex gap-1.5 sm:max-w-md" role="group" aria-label={t("plans.fixedDays")}>
          {WEEKDAY_KEYS.map((key, i) => {
            const on = days.includes(i);
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => onSetWeekdays(s.id, on ? days.filter((d) => d !== i) : [...days, i])}
                className="field-btn min-w-0 flex-1 !px-0"
                data-solid={on || undefined}
              >
                {t(`settings.${key}`)}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="field-btn mt-3 !h-14 w-full !text-[1.0625rem] sm:w-auto sm:!px-10"
          data-solid
          onClick={() => onStart(s.id)}
          disabled={startingId === s.id}
        >
          <Play className="h-5 w-5" fill="currentColor" />
          {startingId === s.id ? t("plans.starting") : t("plans.start")}
        </button>
      </div>

      <div className="tone p-5 sm:p-8" style={toneVars(splitTone(s.name))}>
        {s.exercises.length === 0 ? (
          <p className="text-ink2">{t("plans.noExercisesInDay")}</p>
        ) : (
          <DndContext
            sensors={exerciseSensors}
            collisionDetection={closestCenter}
            onDragEnd={(e) => onExerciseDragEnd(s.id, e)}
          >
            <SortableContext items={pseIds} strategy={rectSortingStrategy}>
              <ul className="-my-3 grid grid-cols-[minmax(0,1fr)] gap-x-12 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
                {pseIds
                  .map((id) => byId.get(id))
                  .filter((p): p is Pse => !!p)
                  .map((pse) => (
                    <SortablePseRow
                      key={pse.id}
                      pse={pse}
                      onRemove={onRemovePse}
                      onUpdatePse={onUpdatePse}
                      targetSetsLabel={t("plans.targetSets")}
                    />
                  ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}
        <Button variant="outline" className="mt-5" onClick={() => onPickExercise(s.id)}>
          <Plus />
          {t("workouts.addExercise")}
        </Button>

        {/* After this day the finish summary (and the Watch) offer indoor run/bike or elliptical. */}
        <button
          type="button"
          role="switch"
          aria-checked={!!s.cardioAfter}
          onClick={() => onSetCardioAfter(s.id, !s.cardioAfter)}
          className="mt-6 flex w-full items-center gap-4 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t("plans.cardioAfter")}</span>
            <span className="mt-0.5 block max-w-[52ch] text-sm text-ink2">{t("plans.cardioAfterHint")}</span>
          </span>
          <span aria-hidden className="switch" data-on={s.cardioAfter || undefined} />
        </button>
      </div>
    </li>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

interface PlanDetailViewProps {
  planId: string;
}

export function PlanDetailView({ planId }: PlanDetailViewProps) {
  const { t } = useI18n();
  const router = useRouter();
  const [plan, setPlan] = useState<PlanDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [planNameDraft, setPlanNameDraft] = useState("");
  const [savingPlanName, setSavingPlanName] = useState(false);

  const [dayDialogOpen, setDayDialogOpen] = useState(false);
  const [dayName, setDayName] = useState("");
  const [addingDay, setAddingDay] = useState(false);

  const [pickerSessionId, setPickerSessionId] = useState<string | null>(null);
  const [addingExercise, setAddingExercise] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);

  // DnD order state
  const [sessionIds, setSessionIds] = useState<string[]>([]);
  const [pseIdsBySession, setPseIdsBySession] = useState<Map<string, string[]>>(new Map());
  const sessionReorderPending = useRef(false);
  const pseReorderPending = useRef(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } })
  );

  const load = useCallback(async () => {
    setError(null);

    // Cache-first, always — paints the last-known plan instantly instead of
    // blocking on the network, then a fresh fetch below quietly replaces it.
    const cached = await loadPlanDetailCache<PlanDetail>(planId);
    if (cached) {
      setPlan(cached);
      setPlanNameDraft(cached.name);
      setLoading(false);
    } else {
      setLoading(true);
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      if (!cached) setError(t("plans.loadFailed"));
      setLoading(false);
      return;
    }

    try {
      const res = await fetch(`/api/plans/${planId}`);
      if (res.status === 404) {
        // Authoritative: the plan is genuinely gone server-side, so a stale
        // cached copy would be actively misleading — clear it rather than
        // leaving it on screen.
        setPlan(null);
        setError(t("plans.planNotFound"));
        setLoading(false);
        return;
      }
      if (!res.ok) {
        if (!cached) setError(t("plans.loadFailed"));
        setLoading(false);
        return;
      }
      const json = await res.json();
      const p = json.data as PlanDetail;
      setPlan(p);
      setPlanNameDraft(p.name);
      void savePlanDetailCache(planId, p);
    } catch {
      if (!cached) setError(t("plans.loadFailed"));
    }
    setLoading(false);
  }, [planId, t]);

  useEffect(() => {
    load();
  }, [load]);

  // Sync order state whenever plan is loaded
  useEffect(() => {
    if (!plan) return;
    setSessionIds([...plan.sessions].sort((a, b) => a.order - b.order).map((s) => s.id));
    const map = new Map<string, string[]>();
    for (const s of plan.sessions) {
      map.set(s.id, [...s.exercises].sort((a, b) => a.order - b.order).map((p) => p.id));
    }
    setPseIdsBySession(map);
  }, [plan]);

  // ── Session drag ────────────────────────────────────────────────────────

  async function handleSessionDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id || !plan) return;

    const oldIdx = sessionIds.indexOf(active.id as string);
    const newIdx = sessionIds.indexOf(over.id as string);
    const newIds = arrayMove(sessionIds, oldIdx, newIdx);
    setSessionIds(newIds);

    setPlan((prev) => {
      if (!prev) return prev;
      const byId = new Map(prev.sessions.map((s) => [s.id, s]));
      return {
        ...prev,
        sessions: newIds.map((id, i) => ({ ...byId.get(id)!, order: i + 1 })),
      };
    });

    if (sessionReorderPending.current) return;
    sessionReorderPending.current = true;
    try {
      await fetch(`/api/plans/${planId}/sessions/reorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: newIds }),
      });
    } finally {
      sessionReorderPending.current = false;
    }
  }

  // ── Exercise drag ───────────────────────────────────────────────────────

  async function handleExerciseDragEnd(sessionId: string, event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const currentIds = pseIdsBySession.get(sessionId) ?? [];
    const oldIdx = currentIds.indexOf(active.id as string);
    const newIdx = currentIds.indexOf(over.id as string);
    const newIds = arrayMove(currentIds, oldIdx, newIdx);

    setPseIdsBySession((prev) => new Map([...prev, [sessionId, newIds]]));
    setPlan((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sessions: prev.sessions.map((s) => {
          if (s.id !== sessionId) return s;
          const byId = new Map(s.exercises.map((p) => [p.id, p]));
          return {
            ...s,
            exercises: newIds.map((id, i) => ({ ...byId.get(id)!, order: i + 1 })),
          };
        }),
      };
    });

    if (pseReorderPending.current) return;
    pseReorderPending.current = true;
    try {
      await fetch(`/api/plan-sessions/${sessionId}/exercises/reorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: newIds }),
      });
    } finally {
      pseReorderPending.current = false;
    }
  }

  // ── CRUD handlers ───────────────────────────────────────────────────────

  async function savePlanName() {
    const trimmed = planNameDraft.trim();
    if (!plan) return;
    if (!trimmed) {
      setPlanNameDraft(plan.name);
      return;
    }
    if (trimmed === plan.name) return;
    setSavingPlanName(true);
    await fetch(`/api/plans/${planId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    setSavingPlanName(false);
    toast.success(t("plans.nameSaved"));
    await load();
  }

  async function deletePlan() {
    if (!confirm(t("plans.deletePlanConfirm"))) return;
    const res = await fetch(`/api/plans/${planId}`, { method: "DELETE" });
    if (res.ok) router.push(ROUTES.plans);
  }

  async function addDay(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = dayName.trim();
    if (!trimmed) return;
    setAddingDay(true);
    const res = await fetch(`/api/plans/${planId}/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    setAddingDay(false);
    if (!res.ok) return;
    setDayDialogOpen(false);
    setDayName("");
    await load();
  }

  // A weekday belongs to one day per plan: shown at once, the server frees it on the other day.
  async function setWeekdays(sessionId: string, weekdays: number[]) {
    setPlan((prev) => prev && {
      ...prev,
      sessions: prev.sessions.map((s) => s.id === sessionId
        ? { ...s, weekdays: [...weekdays].sort() }
        : { ...s, weekdays: (s.weekdays ?? []).filter((d) => !weekdays.includes(d)) }),
    });
    const res = await fetch(`/api/plan-sessions/${sessionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weekdays }),
    }).catch(() => null);
    if (!res?.ok) await load();
  }

  async function setCardioAfter(sessionId: string, cardioAfter: boolean) {
    setPlan((prev) => prev && {
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === sessionId ? { ...s, cardioAfter } : s)),
    });
    const res = await fetch(`/api/plan-sessions/${sessionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cardioAfter }),
    }).catch(() => null);
    if (!res?.ok) await load();
  }

  // Other plans for "move this day to …" (names only; the list page has the details).
  const [otherPlans, setOtherPlans] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    fetch("/api/plans")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const list = (json?.data ?? []) as { id: string; name: string }[];
        setOtherPlans(list.filter((p) => p.id !== planId).map((p) => ({ id: p.id, name: p.name })));
      })
      .catch(() => {});
  }, [planId]);

  async function moveSession(sessionId: string, targetPlanId: string) {
    const target = otherPlans.find((p) => p.id === targetPlanId);
    const res = await fetch(`/api/plan-sessions/${sessionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId: targetPlanId }),
    }).catch(() => null);
    const json = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) {
      toast.error(json?.error ?? t("common.saveFailed"));
      return;
    }
    toast.success(`${t("plans.movedTo")} ${target?.name ?? ""}`.trim());
    // This plan had no other day and is gone now: continue in the plan it went to.
    if (json?.deletedPlanId === planId) router.push(planHref(targetPlanId));
    else await load();
  }

  async function deleteSession(sessionId: string) {
    if (!confirm(t("plans.removeDayConfirm"))) return;
    await fetch(`/api/plan-sessions/${sessionId}`, { method: "DELETE" });
    await load();
  }

  async function handleAddExercise(exercise: { id: string }) {
    if (!pickerSessionId) return;
    setAddingExercise(true);
    const res = await fetch(`/api/plan-sessions/${pickerSessionId}/exercises`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ exerciseId: exercise.id }),
    });
    setAddingExercise(false);
    setPickerSessionId(null);
    if (res.ok) await load();
  }

  async function updatePse(pseId: string, patch: PsePatch) {
    const res = await fetch(`/api/plan-session-exercises/${pseId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      toast.error(json?.error ?? t("common.saveFailed"));
    }
    await load();
  }

  async function removePse(pseId: string) {
    await fetch(`/api/plan-session-exercises/${pseId}`, { method: "DELETE" });
    await load();
  }

  async function startSessionOffline(sessionId: string) {
    const session = plan?.sessions.find((s) => s.id === sessionId);
    if (!session) return;
    await startPlanSessionOffline({
      id: session.id,
      name: session.name,
      exercises: session.exercises.map((pse) => ({
        exerciseId: pse.exerciseId,
        targetSets: pse.targetSets,
        repMin: pse.repMin,
        repMax: pse.repMax,
        restSeconds: pse.restSeconds,
        exercise: pse.exercise,
      })),
    });
    notifyActiveWorkoutChanged();
    // Client-generated ids can't be opened directly (see workout-href.ts) —
    // land on /workouts/new instead, whose mount effect already picks up a
    // just-queued active offline workout and renders it inline.
    router.push(ROUTES.newWorkout);
  }

  async function startSession(sessionId: string) {
    setStartingId(sessionId);
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await startSessionOffline(sessionId);
      setStartingId(null);
      return;
    }
    try {
      const res = await fetch(`/api/plan-sessions/${sessionId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume: true }),
      });
      if (!res.ok) {
        setStartingId(null);
        return;
      }
      const json = await res.json();
      const id = json.data?.id as string | undefined;
      if (id) {
        notifyActiveWorkoutChanged();
        router.push(workoutHref(id));
      }
    } catch {
      await startSessionOffline(sessionId);
    }
    setStartingId(null);
  }

  // ── Render ──────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="space-y-6" aria-hidden>
        <div className="skeleton h-14 w-3/4" />
        <div className="skeleton h-96 !rounded-[32px]" />
      </div>
    );
  }

  if (error || !plan) {
    return (
      <div>
        <BackButton href={ROUTES.plans} />
        <h1 className="section-title">{error ?? t("plans.planNotFound")}</h1>
      </div>
    );
  }

  const orderedSessions = sessionIds
    .map((id) => plan.sessions.find((s) => s.id === id))
    .filter((s): s is PlanSession => !!s);

  return (
    <div className="space-y-8">
      <header>
        <div className="flex items-center justify-between">
          <BackButton href={ROUTES.plans} />
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button type="button" variant="outline" size="icon" className="mb-5" aria-label={t("plans.moreActions")} />}
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem variant="destructive" onClick={() => void deletePlan()}>
                <Trash2 className="mr-1 h-4 w-4" />
                {t("plans.deletePlan")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <h1 className="sr-only">{plan.name}</h1>
        {/* Inline-editable title: saves on blur / Enter, no extra button. */}
        <input
          aria-label={t("plans.renamePlan")}
          value={planNameDraft}
          onChange={(e) => setPlanNameDraft(e.target.value)}
          onBlur={() => void savePlanName()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          maxLength={120}
          disabled={savingPlanName}
          className="title-field"
        />
        {plan.description ? <p className="mt-1 max-w-[60ch] text-lg text-ink2">{plan.description}</p> : null}
      </header>

      {plan.sessions.length === 0 ? (
        <p className="max-w-lg text-lg text-ink2">{t("plans.emptyHint")}</p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleSessionDragEnd}
        >
          <SortableContext items={sessionIds} strategy={verticalListSortingStrategy}>
            <ul className="space-y-4">
              {orderedSessions.map((s) => (
                <SortableSessionCard
                  key={s.id}
                  s={s}
                  pseIds={pseIdsBySession.get(s.id) ?? s.exercises.map((p) => p.id)}
                  exerciseSensors={sensors}
                  startingId={startingId}
                  onStart={startSession}
                  onPickExercise={setPickerSessionId}
                  onDeleteSession={deleteSession}
                  otherPlans={otherPlans}
                  onMoveSession={moveSession}
                  onSetWeekdays={setWeekdays}
                  onSetCardioAfter={setCardioAfter}
                  onRemovePse={removePse}
                  onUpdatePse={updatePse}
                  onExerciseDragEnd={handleExerciseDragEnd}
                  t={t}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      <Button size="lg" variant="secondary" className="w-full" onClick={() => setDayDialogOpen(true)}>
        <Plus />
        {t("plans.addWorkoutDay")}
      </Button>

      <Dialog open={dayDialogOpen} onOpenChange={setDayDialogOpen}>
        <DialogContent>
          <form onSubmit={addDay} className="grid gap-5">
            <DialogHeader>
              <DialogTitle>{t("plans.newDayTitle")}</DialogTitle>
            </DialogHeader>
            <div>
              <Label htmlFor="day-name">{t("plans.dayName")}</Label>
              <Input
                id="day-name"
                className="mt-2"
                value={dayName}
                onChange={(e) => setDayName(e.target.value)}
                placeholder={t("plans.dayNamePlaceholder")}
                maxLength={100}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDayDialogOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={addingDay}>
                {addingDay ? t("common.saving") : t("plans.addDay")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ExercisePickerDialog
        open={!!pickerSessionId}
        onOpenChange={(o) => !o && setPickerSessionId(null)}
        onSelect={handleAddExercise}
        loading={addingExercise}
      />
    </div>
  );
}
