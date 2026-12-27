"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "@/components/app-link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Check, Flame, GripVertical, MoreHorizontal, Plus, Trash2, X } from "lucide-react";
import { BarbellSide, Plate } from "@/components/plate/plate";
import { CountUp } from "@/components/plate/count-up";
import { FitTitle } from "@/components/plate/fit-title";
import { BackButton } from "@/components/layout/back-button";
import { splitTone, toneVars } from "@/lib/split-hue";
import { WorkoutShareButton } from "./workout-share-button";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ROUTES, exercisePath, DEFAULT_REST_TIMER, WARMUP_REST_SECONDS } from "@/lib/constants";
import { workoutHref } from "@/lib/workout-href";
import { createGuardedPoll } from "@/lib/guarded-poll";
import type { ExerciseHistory, PreviousLogEntry, PreviousSetEntry } from "@/features/workouts/previous-logs-types";
import type { CoachReason, WeightUnit } from "@/features/workouts/progression";
import {
  coachExercise,
  nextTimeIncreases,
  workoutAsHistory,
  type ExerciseCoaching,
  type NextTimeItem,
} from "@/features/workouts/coaching";
import {
  addToExerciseHistoryCache,
  loadExerciseHistoryCache,
  saveExerciseHistoryCache,
} from "@/lib/offline/screen-caches";
import { ExercisePickerDialog, type ExercisePickerExercise } from "./exercise-picker-dialog";
import { SetRow } from "./set-row";
import { CREATE_WRITE, writeOrQueue } from "@/lib/offline/write-or-queue";
import { useRestTimerActions } from "../rest-timer-context";
import { useWorkoutTimer } from "../hooks/use-workout-timer";
import { sortSetsForDisplay } from "../set-sort";
import { buildWarmupRamp } from "../warmup";
import { CardioAfterPicker } from "@/features/cardio/cardio-after-picker";
import { useI18n } from "@/lib/i18n-provider";
import type { WorkoutData, WorkoutExerciseData, WorkoutSetData } from "@/features/workouts/workout-types";
import { planFinished, shouldRestAfterExercise } from "@/features/workouts/superset-utils";
import { summarizeWorkout } from "@/features/workouts/workout-progress";
import { useScreenWakeLock } from "@/lib/use-screen-wake-lock";
import { muscleGroupLabel } from "@/lib/muscle-group-label";
import { WorkoutProgressBar } from "./workout-progress-card";
import {
  enqueueWorkoutOp,
  listQueueForWorkout,
  loadWorkoutSnapshot,
  patchWorkoutListCacheEntry,
  purgeWorkoutLocal,
  saveWorkoutSnapshot,
} from "@/lib/offline/workout-offline-store";
import { notifyActiveWorkoutChanged } from "@/components/layout/active-workout-banner";
import { hapticWorkoutCompleted, hapticPersonalRecord } from "@/lib/native/haptics";
import { syncTrainingCalendar } from "@/lib/native/calendar";
import { Capacitor } from "@capacitor/core";
import {
  syncActiveWorkoutToWatch,
  wakeWatchAppForWorkout,
  clearWatchWorkoutState,
  computeRestTimerEndsAt,
  latestRestAnchor,
  WatchConnectivity,
} from "@/lib/native/watch-connectivity";

type NativeWatchPending = {
  id: string;
  planSessionId: string;
  name: string;
  startedAt: string;
  restTimerAdjustSeconds?: number;
  queue?: Array<{ kind?: string }>;
  workoutExercises: Array<{
    id: string;
    supersetGroup?: number | null;
    exercise: { id: string; name: string; muscleGroup: string };
    sets: Array<{
      id: string; setNumber: number; reps: number | null; weight: number | null;
      isWarmup?: boolean; isCompleted: boolean; completedAt: string | null;
    }>;
  }>;
};

/** Workouts this app session has already force-launched the Watch app for.
 *  Module scope, not a ref: `startWatchApp` yanks the Watch to the
 *  foreground, so navigating away from a workout and back — which remounts
 *  this component and would reset a ref — must not interrupt whatever the
 *  user is doing on their wrist a second time. */
const wokenWatchWorkoutIds = new Set<string>();

const noopSubscribe = () => () => {};

function nativeWatchPendingToWorkout(pending: NativeWatchPending): WorkoutData {
  return {
    id: pending.id,
    name: pending.name,
    notes: null,
    startedAt: pending.startedAt,
    completedAt: null,
    durationSeconds: null,
    planSessionId: pending.planSessionId,
    restTimerDefaultSeconds: DEFAULT_REST_TIMER,
    restTimerAdjustSeconds: pending.restTimerAdjustSeconds ?? 0,
    workoutExercises: pending.workoutExercises.map((we, order) => ({
      id: we.id,
      exerciseId: we.exercise.id,
      order,
      supersetGroup: we.supersetGroup ?? null,
      notes: null,
      isCompleted: false,
      exercise: { ...we.exercise, equipment: "OTHER" },
      sets: we.sets.map((set) => ({
        ...set,
        rpe: null,
        isWarmup: set.isWarmup ?? false,
      })),
    })),
  };
}

function formatShortDate(iso: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

function formatDuration(seconds: number | null | undefined) {
  if (seconds == null) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return `${h}h ${rm}m`;
  }
  return `${m}m ${s}s`;
}

function renumberSets(sets: WorkoutSetData[]): WorkoutSetData[] {
  return sets.map((s, i) => ({ ...s, setNumber: i + 1 }));
}

function mapApiSet(raw: Record<string, unknown>): WorkoutSetData {
  return {
    id: String(raw.id),
    setNumber: Number(raw.setNumber),
    reps: raw.reps == null ? null : Number(raw.reps),
    weight: raw.weight == null ? null : Number(raw.weight),
    rpe: raw.rpe == null ? null : Number(raw.rpe),
    isWarmup: !!raw.isWarmup,
    isCompleted: !!raw.isCompleted,
    completedAt: raw.completedAt == null ? null : String(raw.completedAt),
  };
}

function formatWeightForHint(n: number): string {
  const v = Math.round(Number(n) * 100) / 100;
  return v.toLocaleString();
}

function formatSetHint(
  entry: PreviousSetEntry,
  weightUnit: string,
  t: (key: string, params?: Record<string, string | number | undefined>) => string
): string | null {
  if (entry.weight == null && entry.reps == null) return null;
  const weight = entry.weight != null ? formatWeightForHint(Number(entry.weight)) : "";
  const w = weight ? `${weight} ${weightUnit}` : "";
  const r = entry.reps != null ? String(entry.reps) : "";
  const values = weight && r ? `${weight} × ${r}` : w || r;
  return t("workouts.previousTrainingHint", { values });
}

/** One short sentence: why the trainer suggests this today. */
function coachReasonText(
  reason: CoachReason,
  weightUnit: WeightUnit,
  t: (key: string, params?: Record<string, string | number | undefined>) => string
): string {
  const { key, ...params } = reason;
  return t(`workouts.coach.${key}`, {
    ...params,
    ...("weight" in reason
      ? { weight: `${formatWeightForHint(reason.weight)} ${weightUnit === "LB" ? "lb" : "kg"}` }
      : {}),
  });
}

/** Find the matching previous set for a given working-set index (0-based among non-warmups). */
function getPreviousHintForSet(
  prevSets: PreviousLogEntry | undefined,
  workingSetIndex: number,
): PreviousSetEntry | undefined {
  if (!prevSets || prevSets.length === 0) return undefined;
  return prevSets[workingSetIndex];
}

function patchSetInWorkout(
  w: WorkoutData,
  setId: string,
  body: Record<string, unknown>,
  complete: boolean
): WorkoutData {
  return {
    ...w,
    workoutExercises: w.workoutExercises.map((we) => ({
      ...we,
      sets: we.sets.map((set) => {
        if (set.id !== setId) return set;
        const next = { ...set };
        if (body.reps !== undefined) next.reps = typeof body.reps === "number" ? body.reps : null;
        if (body.weight !== undefined) next.weight = typeof body.weight === "number" ? body.weight : null;
        if (body.isCompleted === true || complete) {
          next.isCompleted = true;
          // Offline optimistic path — without this, computeRestTimerEndsAt
          // (watch-connectivity.ts) has no fresh anchor for this completion
          // until the offline queue syncs and a real completedAt comes back
          // from the server, so the Watch's rest timer wouldn't reset yet.
          next.completedAt =
            typeof body.completedAt === "string" ? body.completedAt : new Date().toISOString();
        }
        return next;
      }),
    })),
  };
}

interface SortableExerciseCardProps {
  we: WorkoutExerciseData;
  isActive: boolean;
  workoutId: string;
  weightLabel: string;
  weightUnit: "KG" | "LB";
  useLocalWrites: boolean;
  previousSets?: PreviousLogEntry;
  coaching?: ExerciseCoaching;
  onRemove: (weId: string) => void;
  onGroupWithNext: (weId: string) => void;
  onUngroup: (weId: string) => void;
  canGroupWithNext: boolean;
  onAddSet: (weId: string, isWarmup?: boolean) => void;
  onGenerateWarmups: (weId: string) => void;
  generatingWarmups: boolean;
  onMergeSet: (weId: string, data: WorkoutSetData) => void;
  onRemoveSet: (weId: string, setId: string) => void;
  onSetCompleted: (weId: string, setId: string) => void;
  patchSetOffline: (setId: string, body: Record<string, unknown>, complete: boolean) => Promise<void>;
  deleteSetOffline: (setId: string) => Promise<void>;
  t: (key: string, params?: Record<string, string | number | undefined>) => string;
  /** Edit weight/reps on an already-finished workout */
  reviseCompletedSets?: boolean;
}

const SortableExerciseCard = memo(function SortableExerciseCard({
  we,
  isActive,
  workoutId,
  weightLabel,
  weightUnit,
  useLocalWrites,
  previousSets,
  coaching,
  onRemove,
  onGroupWithNext,
  onUngroup,
  canGroupWithNext,
  onAddSet,
  onGenerateWarmups,
  generatingWarmups,
  onMergeSet,
  onRemoveSet,
  onSetCompleted,
  patchSetOffline,
  deleteSetOffline,
  t,
  reviseCompletedSets = false,
}: SortableExerciseCardProps) {
  const rowDisabled = !isActive && !reviseCompletedSets;
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: we.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    position: "relative",
    zIndex: isDragging ? 10 : undefined,
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={cn(
        "rounded-[28px] bg-card p-3 sm:p-6",
        isDragging && "shadow-[var(--bar-shadow)]",
        // Superset partners stick together as one block.
        we.supersetGroup != null && "ml-4 before:absolute before:inset-y-3 before:-left-4 before:w-1.5 before:rounded-full before:bg-tone",
      )}
    >
        <header className="flex items-start gap-1 pl-1">
          {isActive && (
            <button
              type="button"
              className="-ml-2 flex h-11 w-8 shrink-0 cursor-grab touch-none items-center justify-center text-ink3 hover:text-foreground active:cursor-grabbing"
              aria-label={t("workouts.dragToReorderAria")}
              {...attributes}
              {...listeners}
            >
              <GripVertical className="h-5 w-5" />
            </button>
          )}
          <div className="min-w-0 flex-1 pt-1.5">
            <h2 className="section-title break-words hyphens-auto">
              <Link href={exercisePath(we.exercise.id)} className="underline-offset-4 hover:underline">
                {we.exercise.name}
              </Link>
            </h2>
            <p className="mt-1 text-sm text-ink2">
              {muscleGroupLabel(t, we.exercise.muscleGroup)}
              {we.supersetGroup != null ? `, ${t("workouts.supersetLabel")}` : ""}
              {we.repMin != null && we.repMax != null
                ? `, ${we.repMin === we.repMax ? we.repMin : `${we.repMin}–${we.repMax}`} ${t("workouts.reps")}`
                : ""}
            </p>
            {isActive && coaching?.reason ? (
              <p className="mt-1.5 text-[0.9375rem] leading-snug font-medium text-pretty" aria-live="polite">
                {coachReasonText(coaching.reason, weightUnit, t)}
              </p>
            ) : null}
          </div>
          {isActive && <DropdownMenu><DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon" className="-mr-1 shrink-0" aria-label={t("workouts.moreActions")} />}><MoreHorizontal /></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-64">
            {canGroupWithNext && <DropdownMenuItem onClick={() => onGroupWithNext(we.id)}>{t("workouts.supersetGroupWithNext")}</DropdownMenuItem>}
            {we.supersetGroup != null && <DropdownMenuItem onClick={() => onUngroup(we.id)}>{t("workouts.supersetDissolve")}</DropdownMenuItem>}
            <DropdownMenuItem variant="destructive" onClick={() => onRemove(we.id)}><Trash2 className="mr-1 h-4 w-4" />{t("workouts.removeExerciseAria")}</DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>}
        </header>
        <div className="mt-3 space-y-1.5">
          {sortSetsForDisplay(we.sets).map((set, idx, sorted) => {
            let workingIdx = 0;
            if (!set.isWarmup) {
              for (const s of sorted) {
                if (s.id === set.id) break;
                if (!s.isWarmup) workingIdx++;
              }
            }
            const prevEntry = !set.isWarmup
              ? getPreviousHintForSet(previousSets, workingIdx)
              : undefined;
            const progressionSuggestion = !set.isWarmup
              ? coaching?.suggestions.find((suggestion) => suggestion.setIndex === workingIdx)
              : undefined;
            const nextOpenId = sorted.find((s) => !s.isCompleted)?.id;
            const above = idx > 0 ? sorted[idx - 1] : undefined;
            return (
            <SetRow
              key={set.id}
              set={set}
              workoutId={workoutId}
              isNext={isActive && set.id === nextOpenId}
              prevSetValues={
                above && (above.weight != null || above.reps != null)
                  ? { setNumber: above.setNumber, weight: above.weight, reps: above.reps }
                  : null
              }
              weightStep={coaching?.step}
              isBarbell={we.exercise.equipment === "BARBELL"}
              weightUnitLabel={weightLabel}
              unlockCompleted={reviseCompletedSets}
              previousHint={
                prevEntry && set.weight == null && set.reps == null && !set.isCompleted
                  ? formatSetHint(prevEntry, weightLabel, t)
                  : null
              }
              progressionSuggestion={
                progressionSuggestion && (set.weight == null || set.reps == null) && !set.isCompleted
                  ? progressionSuggestion
                  : null
              }
              onMergeSet={
                useLocalWrites || (!isActive && !reviseCompletedSets)
                  ? undefined
                  : (data) => onMergeSet(we.id, data)
              }
              onRemoveSet={
                useLocalWrites || (!isActive && !reviseCompletedSets)
                  ? undefined
                  : () => onRemoveSet(we.id, set.id)
              }
              onComplete={() => onSetCompleted(we.id, set.id)}
              disabled={rowDisabled}
              offlineHandlers={
                useLocalWrites && isActive
                  ? {
                      patchSet: (body, complete) => patchSetOffline(set.id, body, complete),
                      deleteSet: () => deleteSetOffline(set.id),
                    }
                  : undefined
              }
              queueFallback={
                !useLocalWrites && isActive
                  ? {
                      patchSet: (body, complete) => patchSetOffline(set.id, body, complete),
                      deleteSet: () => deleteSetOffline(set.id),
                    }
                  : undefined
              }
            />
            );
          })}
          {isActive && (
            <div className="flex flex-wrap gap-2 pt-3">
              <Button type="button" variant="outline" onClick={() => onAddSet(we.id)}>
                <Plus />
                {t("workouts.set")}
              </Button>
              {!we.sets.some((set) => set.isWarmup) ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onGenerateWarmups(we.id)}
                  disabled={generatingWarmups}
                  aria-label={t("workouts.generateWarmupsAria")}
                >
                  <Flame />
                  {generatingWarmups ? t("workouts.generatingWarmups") : t("workouts.generateWarmups")}
                </Button>
              ) : null}
            </div>
          )}
        </div>
    </article>
  );
}, (prev, next) =>
  prev.we === next.we &&
  prev.isActive === next.isActive &&
  prev.workoutId === next.workoutId &&
  prev.weightLabel === next.weightLabel &&
  prev.weightUnit === next.weightUnit &&
  prev.useLocalWrites === next.useLocalWrites &&
  prev.previousSets === next.previousSets &&
  prev.coaching === next.coaching &&
  prev.generatingWarmups === next.generatingWarmups &&
  prev.canGroupWithNext === next.canGroupWithNext &&
  prev.reviseCompletedSets === next.reviseCompletedSets
);

interface WorkoutDetailProps {
  workoutId: string;
  defaultRestSeconds: number;
  weightUnit: "KG" | "LB";
  /** Server-prefetched workout — renders instantly; the client refresh
   *  (offline queue check + revalidation) still runs silently on mount. */
  initialWorkout?: WorkoutData | null;
}

export function WorkoutDetail({
  workoutId,
  defaultRestSeconds,
  weightUnit,
  initialWorkout = null,
}: WorkoutDetailProps) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [workout, setWorkout] = useState<WorkoutData | null>(initialWorkout);
  const [loading, setLoading] = useState(initialWorkout == null);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [addingExercise, setAddingExercise] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [deletingWorkout, setDeletingWorkout] = useState(false);
  const [netOnline, setNetOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [offlineOriginSession, setOfflineOriginSession] = useState(false);
  const [pendingQueue, setPendingQueue] = useState(false);
  // A Watch-started workout that has not reached the server yet lives in the
  // native App Group queue. Treat it as local for UI purposes, but never put
  // a second copy of its operations in IndexedDB.
  const [nativeWatchOffline, setNativeWatchOffline] = useState(false);
  // Set once the native replay reports this workout's local UUID has been
  // rekeyed to a server id and a route redirect is in flight. Suppresses the
  // "Workout not found" 404 that the local id would otherwise produce in the
  // gap before the new route mounts. A ref mirrors it so the async loadWorkout
  // guard reads the current value without a stale closure.
  const [rekeyRedirecting, setRekeyRedirecting] = useState(false);
  const rekeyRedirectingRef = useRef(false);
  // In-app replacement for window.confirm(): native WKWebView JS-dialog
  // panels can silently fail to appear (observed on-device stuck behind an
  // await that never resolves — no dialog, no error, no way to proceed) when
  // another system alert/permission-sheet has recently been shown, which is
  // common in this app given HealthKit sync retries and the Face ID gate.
  // This sidesteps the native dialog bridge entirely.
  const [confirmState, setConfirmState] = useState<{
    message: string;
    resolve: (value: boolean) => void;
  } | null>(null);
  const askConfirm = useCallback((message: string) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ message, resolve });
    });
  }, []);
  /** The last sessions of today's exercises; the trainer works on these. */
  const [history, setHistory] = useState<ExerciseHistory>({});
  const coaching = useMemo<Record<string, ExerciseCoaching>>(
    () =>
      workout && !workout.completedAt
        ? Object.fromEntries(
            workout.workoutExercises.map((we) => [
              we.id,
              coachExercise(we, history[we.exerciseId], weightUnit, workout.startedAt),
            ])
          )
        : {},
    [workout, history, weightUnit]
  );
  const [generatingWarmups, setGeneratingWarmups] = useState(false);
  const generatingWarmupsRef = useRef(false);
  const [reviseCompletedSets, setReviseCompletedSets] = useState(false);
  const [summaryNote, setSummaryNote] = useState("");
  const [savingSummaryNote, setSavingSummaryNote] = useState(false);
  const summaryDoneRef = useRef<HTMLButtonElement>(null);
  const [completionSummary, setCompletionSummary] = useState<{
    /** From the /complete response — `workout` only catches up after a reload. */
    durationSeconds?: number | null;
    records?: { exerciseName: string; weight: number; reps: number }[];
    nextTime: NextTimeItem[];
    hasPrevious: boolean;
    previousVolume: number;
    currentVolume: number;
    volumeDelta: number;
    volumeDeltaPct: number | null;
  } | null>(null);

  const restTimer = useRestTimerActions();

  const fireRestDone = useCallback(() => {
    toast.success(t("workouts.restDoneToast"), { duration: 8000 });
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(t("workouts.restNotificationTitle"), {
        body: t("workouts.restNotificationBody"),
      });
    }
  }, [t]);
  const startedAt = workout ? new Date(workout.startedAt) : null;
  const { formatted: elapsedLabel } = useWorkoutTimer(startedAt);

  const isActive = workout && !workout.completedAt;
  // "Cardio danach" stays offered for 3 h after finishing. Minute-resolution
  // clock read after hydration only (the server snapshot is 0), so the
  // server-rendered page never disagrees with the client.
  const nowMinute = useSyncExternalStore(noopSubscribe, () => Math.floor(Date.now() / 60_000), () => 0);
  const cardioOfferOpen =
    !!workout?.completedAt &&
    nowMinute > 0 &&
    nowMinute * 60_000 - new Date(workout.completedAt).getTime() < 3 * 3600_000;
  // Keep the phone awake for the whole session, not only during rest.
  useScreenWakeLock(!!isActive);
  const weightLabel = weightUnit === "LB" ? "lb" : "kg";
  const useLocalWrites = nativeWatchOffline || !netOnline || offlineOriginSession || pendingQueue;

  // Ordered exercise list — kept in sync with workout state
  const [exerciseIds, setExerciseIds] = useState<string[]>([]);
  const reorderPending = useRef(false);

  const mergeSet = useCallback((weId: string, data: WorkoutSetData) => {
    setWorkout((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        workoutExercises: prev.workoutExercises.map((we) =>
          we.id !== weId
            ? we
            : {
                ...we,
                sets: sortSetsForDisplay(
                  we.sets.map((s) => (s.id === data.id ? { ...s, ...data } : s))
                ),
              }
        ),
      };
    });
  }, []);

  const removeSetFromWe = useCallback((weId: string, setId: string) => {
    setWorkout((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        workoutExercises: prev.workoutExercises.map((we) =>
          we.id !== weId
            ? we
            : { ...we, sets: renumberSets(we.sets.filter((s) => s.id !== setId)) }
        ),
      };
    });
  }, []);

  const replaceSetsForWe = useCallback((weId: string, sets: WorkoutSetData[]) => {
    setWorkout((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        workoutExercises: prev.workoutExercises.map((we) =>
          we.id !== weId ? we : { ...we, sets: sortSetsForDisplay(sets) }
        ),
      };
    });
  }, []);

  useEffect(() => {
    if (workout) {
      setExerciseIds(
        [...workout.workoutExercises]
          .sort((a, b) => a.order - b.order)
          .map((we) => we.id)
      );
    }
  }, [workout]);

  /** Wakes the paired Watch app once per active workout, so a workout
   *  started on the phone shows up on the wrist without the user having to
   *  open the Watch app by hand.
   *
   *  Deliberately its OWN effect, not folded into the rest-timer autostart
   *  below: that one bails out whenever there is no rest period currently
   *  running (mid-superset, or a rest that already elapsed), which has
   *  nothing to do with whether the Watch should be woken. Sharing a guard
   *  meant the common "start a workout, open the Watch" case silently never
   *  woke the Watch at all. */
  useEffect(() => {
    if (!isActive || !workout) return;
    if (wokenWatchWorkoutIds.has(workout.id)) return;
    wokenWatchWorkoutIds.add(workout.id);
    void wakeWatchAppForWorkout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, workout?.id]);

  /** Starts timer surfaces once per workout, including a workout that began
   *  on the Watch and is opened on the phone mid-rest. */
  const autoStartedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isActive || !workout) return;
    if (autoStartedRef.current === workout.id) return;
    const restEndsAt = computeRestTimerEndsAt(workout);
    if (!restEndsAt || restEndsAt * 1000 <= Date.now()) return;
    autoStartedRef.current = workout.id;
    // Anchor-derived, not startRestTimer()'s "fresh from now": opening the phone
    // mid-rest continues the countdown the Watch already shows.
    startRestTimerFromServerAnchor(workout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, workout, defaultRestSeconds]);

  /**
   * Safety net for the rest timer: stop it whenever the workout stops being
   * active, no matter what caused that. The explicit complete/cancel buttons
   * already call restTimer.stop() directly, but a finish or cancel
   * triggered *from the Watch* bypasses this component entirely (it PATCHes
   * the API directly) — this page only learns about it via the next poll
   * tick or a 404, and without this, the rest timer (and its Live Activity)
   * kept running as if the workout were still going.
   */
  const wasActiveRef = useRef(false);
  /** Monotonic counter guarding `loadWorkout` against out-of-order responses. */
  const loadRequestIdRef = useRef(0);
  useEffect(() => {
    if (wasActiveRef.current && !isActive) restTimer.stop();
    wasActiveRef.current = !!isActive;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id || !workout) return;

    const oldIndex = exerciseIds.indexOf(active.id as string);
    const newIndex = exerciseIds.indexOf(over.id as string);
    const newIds = arrayMove(exerciseIds, oldIndex, newIndex);

    setExerciseIds(newIds);

    if (nativeWatchOffline) {
      const byId = new Map(workout.workoutExercises.map((we) => [we.id, we]));
      const next: WorkoutData = {
        ...workout,
        workoutExercises: newIds.map((id, i) => ({ ...byId.get(id)!, order: i + 1 })),
      };
      setWorkout(next);
      await persistLocal(next, { t: "patch_workout", name: next.name });
      return;
    }

    // Reorder workout state locally
    setWorkout((prev) => {
      if (!prev) return prev;
      const byId = new Map(prev.workoutExercises.map((we) => [we.id, we]));
      return {
        ...prev,
        workoutExercises: newIds
          .map((id, i) => ({ ...byId.get(id)!, order: i + 1 }))
          .filter(Boolean),
      };
    });

    if (reorderPending.current) return;
    reorderPending.current = true;
    try {
      const res = await fetch(`/api/workouts/${workoutId}/exercises/reorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: newIds }),
      });
      if (!res.ok) {
        // Roll back optimistic update on failure
        setExerciseIds(exerciseIds);
        setWorkout((prev) => {
          if (!prev) return prev;
          const byId = new Map(prev.workoutExercises.map((we) => [we.id, we]));
          return {
            ...prev,
            workoutExercises: exerciseIds
              .map((id, i) => ({ ...byId.get(id)!, order: i + 1 }))
              .filter(Boolean),
          };
        });
      }
    } catch {
      // Roll back on network error
      setExerciseIds(exerciseIds);
    } finally {
      reorderPending.current = false;
    }
  }

  useEffect(() => {
    const on = () => setNetOnline(true);
    const off = () => setNetOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const loadWorkout = useCallback(async (opts?: { silent?: boolean; signal?: AbortSignal }) => {
    const silent = opts?.silent ?? false;
    const signal = opts?.signal;
    if (!silent) setLoading(true);
    setError(null);

    // Monotonic request id: the 1s active-workout poll can have several
    // fetches in flight at once, and if a slow earlier response lands after a
    // newer one it would overwrite fresh state with stale data (including
    // clobbering an in-progress set edit). Only the most recent request is
    // allowed to apply its result — `isStale()` is checked right before every
    // state mutation below.
    const requestId = ++loadRequestIdRef.current;
    const isStale = () => requestId !== loadRequestIdRef.current;

    try {
      if (Capacitor.isNativePlatform()) {
        try {
          const { pendingJSON } = await WatchConnectivity.getPendingOfflineWorkout();
          const pending = pendingJSON ? JSON.parse(pendingJSON) as NativeWatchPending : null;
          const ended = pending?.queue?.some(({ kind }) => kind === "completeWorkout" || kind === "deleteWorkout");
          if (pending?.id === workoutId && !ended) {
            if (!isStale()) {
              setWorkout(nativeWatchPendingToWorkout(pending));
              setNativeWatchOffline(true);
              setOfflineOriginSession(false);
              setPendingQueue(false);
            }
            return;
          }
          if (!isStale()) setNativeWatchOffline(false);
        } catch {
          // The normal server/IndexedDB paths below remain available.
        }
      }
      const queued = await listQueueForWorkout(workoutId);
      if (queued.length > 0) {
        const snap = await loadWorkoutSnapshot(workoutId);
        if (isStale()) return;
        if (!snap) {
          setWorkout(null);
          setError(t("workouts.offlineNoSnapshot"));
          return;
        }
        setWorkout(snap.data);
        setOfflineOriginSession(snap.offlineOrigin);
        setPendingQueue(true);
        return;
      }

      try {
        const res = await fetch(`/api/workouts/${workoutId}`, { credentials: "include", signal });
        if (isStale()) return;
        if (res.status === 404) {
          // A Watch-offline workout whose local UUID just replayed to a new
          // server id: the old id is legitimately gone server-side, but we're
          // already redirecting to the server route (watchWorkoutSynced).
          // Leave the loading skeleton up instead of flashing "Workout not
          // found" for the split second before the new route mounts.
          if (rekeyRedirectingRef.current) return;
          // A Watch-started offline workout is synced entirely by native code
          // (kicked by OfflineSyncProvider and the reachability monitor on
          // launch). Its local id legitimately 404s until that replay finishes
          // and records the local→server rekey — which, on a cold launch, can
          // land after this page has already mounted and fetched. Rather than
          // flash "Workout not found" for a workout that is merely mid-sync,
          // wait out a short window: poll the durable rekey map (redirect the
          // moment the server id appears) and re-try the id itself. Only after
          // the window elapses do we treat the 404 as real. `isStale()` bails
          // instantly if the user navigates away meanwhile.
          if (Capacitor.isNativePlatform()) {
            const deadline = Date.now() + 6000;
            while (Date.now() < deadline) {
              let serverId: string | null = null;
              try {
                const { rekeyMapJSON } = await WatchConnectivity.getWorkoutRekeyMap();
                const entries = rekeyMapJSON
                  ? (JSON.parse(rekeyMapJSON) as Array<{ localId: string; serverWorkoutId: string }>)
                  : [];
                serverId = entries.find((e) => e.localId === workoutId)?.serverWorkoutId ?? null;
              } catch {
                // Bridge unavailable — keep polling; the retry fetch below may
                // still resolve if the id became readable under its own name.
              }
              if (isStale()) return;
              if (serverId) {
                rekeyRedirectingRef.current = true;
                setRekeyRedirecting(true);
                router.replace(workoutHref(serverId));
                return;
              }
              await new Promise((resolve) => setTimeout(resolve, 600));
              if (isStale()) return;
              const retry = await fetch(`/api/workouts/${workoutId}`, { credentials: "include", signal });
              if (isStale()) return;
              if (retry.ok) {
                const j = (await retry.json()) as { data: WorkoutData };
                setWorkout(j.data);
                await saveWorkoutSnapshot(workoutId, j.data, false);
                if (isStale()) return;
                setOfflineOriginSession(false);
                setPendingQueue(false);
                return;
              }
            }
            // Window elapsed with the workout still absent — fall through.
          }
          // A real 404 means we successfully reached the server and it
          // authoritatively says this workout is gone — e.g. cancelled from
          // the Watch while this page was open. That's different from "we
          // don't know" (network failure below, where the snapshot fallback
          // is still correct): don't resurrect a stale cached copy here, or
          // the phone keeps showing a workout that no longer exists anywhere.
          try {
            await purgeWorkoutLocal(workoutId);
          } catch {
            /* ignore IDB */
          }
          notifyActiveWorkoutChanged();
          setWorkout(null);
          setError(t("workouts.notFound"));
          return;
        }
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          const snap = await loadWorkoutSnapshot(workoutId);
          if (isStale()) return;
          if (snap) {
            setWorkout(snap.data);
            setOfflineOriginSession(snap.offlineOrigin);
            const q2 = await listQueueForWorkout(workoutId);
            if (isStale()) return;
            setPendingQueue(q2.length > 0);
            setError(null);
            return;
          }
          setError(typeof json.error === "string" ? json.error : t("workouts.loadFailed"));
          setWorkout(null);
          return;
        }
        const json = (await res.json()) as { data: WorkoutData };
        if (isStale()) return;
        setWorkout(json.data);
        await saveWorkoutSnapshot(workoutId, json.data, false);
        setOfflineOriginSession(false);
        setPendingQueue(false);
      } catch {
        // Poll aborted by its timeout: not an error, keep the current state.
        if (signal?.aborted) return;
        const snap = await loadWorkoutSnapshot(workoutId);
        if (isStale()) return;
        if (snap) {
          setWorkout(snap.data);
          setOfflineOriginSession(snap.offlineOrigin);
          const q2 = await listQueueForWorkout(workoutId);
          setPendingQueue(q2.length > 0);
          setError(null);
          return;
        }
        setError(t("workouts.loadFailed"));
        setWorkout(null);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [workoutId, t, router]);

  const hasInitialData = useRef(initialWorkout != null);
  useEffect(() => {
    // With server-prefetched data, refresh silently (still picks up the
    // offline queue/snapshot state); otherwise do a full visible load.
    void loadWorkout({ silent: hasInitialData.current });
  }, [loadWorkout]);

  useEffect(() => {
    const sync = () => {
      void listQueueForWorkout(workoutId).then((q) => {
        setPendingQueue(q.length > 0);
        if (q.length === 0) void loadWorkout();
      });
    };
    window.addEventListener("online", sync);
    window.addEventListener("fittrack-offline-synced", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("fittrack-offline-synced", sync);
    };
  }, [workoutId, loadWorkout]);

  // A Watch-started offline workout is replayed natively; when it lands, its
  // local UUID (this route's id) is replaced by a server id and the record
  // under the old id 404s. The native bridge emits the mapping — redirect this
  // view onto the server route ourselves (OfflineSyncProvider does the same,
  // but owning it here guarantees the swap even if that provider's URL match
  // misses) and, crucially, latch `rekeyRedirecting` so the in-flight poll
  // can't paint "Workout not found" during the swap.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let remove: (() => void) | undefined;
    void WatchConnectivity.addListener("watchWorkoutSynced", ({ localId, serverWorkoutId }) => {
      if (localId !== workoutId) return;
      rekeyRedirectingRef.current = true;
      setRekeyRedirecting(true);
      router.replace(workoutHref(serverWorkoutId));
    }).then((handle) => {
      remove = () => handle.remove();
    });
    return () => remove?.();
  }, [workoutId, router]);

  // Cache-first: "last time you did this exercise" used to be skipped
  // entirely whenever writes were local-only (offline, or an unsynced
  // offline-started workout) — the confirm-and-log flow then showed no
  // weight/reps hint at all. Reads whatever's cached per exercise (see
  // saveExerciseHistoryCache in screen-caches.ts) immediately, then refreshes from
  // the network when actually online, regardless of `useLocalWrites` — that
  // flag is about how the CURRENT workout's own writes are routed, not
  // whether fetching read-only history about OTHER, already-completed
  // workouts is safe to attempt.
  useEffect(() => {
    if (!workout || workout.completedAt) return;
    const exerciseIds = [...new Set(workout.workoutExercises.map((we) => we.exerciseId))];
    if (exerciseIds.length === 0) return;
    let cancelled = false;
    (async () => {
      const cached = await loadExerciseHistoryCache(exerciseIds);
      if (!cancelled && Object.keys(cached).length > 0) {
        setHistory((prev) => ({ ...cached, ...prev }));
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      try {
        const res = await fetch(`/api/workouts/${workoutId}/previous-logs`, { credentials: "include" });
        const json = (await res.json()) as { history?: ExerciseHistory };
        if (!cancelled && json.history) {
          setHistory(json.history);
          void saveExerciseHistoryCache(json.history);
        }
      } catch {
        // already showing cache (if any) — nothing more to do
      }
    })();
    return () => {
      cancelled = true;
    };
    // Deliberately keyed on identity/shape, not the whole `workout` object —
    // every set edit replaces `workout` and must not refetch previous logs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workoutId, workout?.id, workout?.completedAt, workout?.workoutExercises?.length]);

  useEffect(() => {
    if (workout?.name != null) setNameDraft(workout.name);
    else if (workout) setNameDraft("");
    // Only resync the draft when the name/workout changes, not on set edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout?.name, workout?.id]);

  useEffect(() => {
    setReviseCompletedSets(false);
  }, [workout?.id]);

  async function persistLocal(next: WorkoutData, op: Parameters<typeof enqueueWorkoutOp>[1]) {
    if (nativeWatchOffline) {
      await WatchConnectivity.updatePendingOfflineWorkout({ workoutJSON: JSON.stringify(next) });
      return;
    }
    await saveWorkoutSnapshot(workoutId, next, offlineOriginSession);
    await enqueueWorkoutOp(workoutId, op);
    setPendingQueue(true);
  }

  async function patchSetOffline(setId: string, body: Record<string, unknown>, complete: boolean) {
    if (!workout) return;
    const merged: Record<string, unknown> = { ...body };
    if (complete) {
      merged.isCompleted = true;
      // Replayed later: the set was done now, not when the network came back.
      merged.completedAt = new Date().toISOString();
    }
    let next: WorkoutData | null = null;
    setWorkout((prev) => {
      if (!prev) return prev;
      next = patchSetInWorkout(prev, setId, merged, complete);
      return next;
    });
    // The updater above may run lazily; never skip the enqueue because of
    // that (a skipped op would be lost silently) — fall back to the current
    // render's workout for the snapshot.
    const snapshot: WorkoutData =
      (next as WorkoutData | null) ?? patchSetInWorkout(workout, setId, merged, complete);
    await persistLocal(snapshot, { t: "patch_set", clientSetId: setId, body: merged });
  }

  async function deleteSetOffline(setId: string) {
    if (!workout) return;
    const next: WorkoutData = {
      ...workout,
      workoutExercises: workout.workoutExercises.map((we) => ({
        ...we,
        sets: renumberSets(we.sets.filter((s) => s.id !== setId)),
      })),
    };
    setWorkout(next);
    await persistLocal(next, { t: "delete_set", clientSetId: setId });
  }

  async function saveName() {
    if (!workout || workout.completedAt) return;
    const trimmed = nameDraft.trim();
    const nextName = trimmed.length ? trimmed : null;
    if (nextName === workout.name || (nextName === null && workout.name === null)) return;
    setSavingName(true);
    if (useLocalWrites) {
      const next = { ...workout, name: nextName };
      setWorkout(next);
      await persistLocal(next, { t: "patch_workout", name: nextName });
      setSavingName(false);
      return;
    }
    const outcome = await writeOrQueue(
      (signal) =>
        fetch(`/api/workouts/${workoutId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ name: nextName }),
          signal,
        }),
      async () => {
        const next = { ...workout, name: nextName };
        setWorkout(next);
        await persistLocal(next, { t: "patch_workout", name: nextName });
      }
    );
    setSavingName(false);
    if (outcome.kind === "queued") return;
    await loadWorkout();
  }

  async function setSupersetGroups(changes: Array<{ id: string; group: number | null }>) {
    if (!workout || workout.completedAt) return;
    const changedIds = new Set(changes.map((change) => change.id));
    const groups = new Map(changes.map((change) => [change.id, change.group]));
    const next: WorkoutData = {
      ...workout,
      workoutExercises: workout.workoutExercises.map((we) =>
        changedIds.has(we.id) ? { ...we, supersetGroup: groups.get(we.id) ?? null } : we
      ),
    };
    setWorkout(next);
    if (useLocalWrites) {
      for (const change of changes) {
        await persistLocal(next, { t: "set_superset_group", clientWeId: change.id, group: change.group });
      }
      return;
    }
    await Promise.all(changes.map((change) => fetch(`/api/workouts/${workoutId}/exercises/${change.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "include",
      body: JSON.stringify({ supersetGroup: change.group }),
    })));
    await loadWorkout({ silent: true });
  }

  async function groupWithNext(weId: string) {
    if (!workout) return;
    const index = exerciseIds.indexOf(weId);
    const current = workout.workoutExercises.find((we) => we.id === weId);
    const next = workout.workoutExercises.find((we) => we.id === exerciseIds[index + 1]);
    if (!current || !next || (current.supersetGroup != null && current.supersetGroup === next.supersetGroup)) return;
    const group = next.supersetGroup ?? Math.max(0, ...workout.workoutExercises.map((we) => we.supersetGroup ?? 0)) + 1;
    await setSupersetGroups([{ id: current.id, group }, { id: next.id, group }]);
  }

  async function ungroupExercise(weId: string) {
    if (!workout) return;
    const group = workout.workoutExercises.find((we) => we.id === weId)?.supersetGroup;
    if (group == null) return;
    await setSupersetGroups(workout.workoutExercises.filter((we) => we.supersetGroup === group).map((we) => ({ id: we.id, group: null })));
  }

  async function handleAddExercise(ex: ExercisePickerExercise, forceLocal = false) {
    if (!workout || workout.completedAt) return;
    if (useLocalWrites || forceLocal) {
      setAddingExercise(true);
      const weId = crypto.randomUUID();
      const setId = crypto.randomUUID();
      const order = workout.workoutExercises.length;
      const newWe: WorkoutExerciseData = {
        id: weId,
        exerciseId: ex.id,
        order,
        supersetGroup: null,
        notes: null,
        isCompleted: false,
        exercise: {
          id: ex.id,
          name: ex.name,
          muscleGroup: ex.muscleGroup,
          equipment: ex.equipment,
        },
        sets: [
          {
            id: setId,
            setNumber: 1,
            reps: null,
            weight: null,
            rpe: null,
            isWarmup: false,
            isCompleted: false,
            completedAt: null,
          },
        ],
      };
      const next: WorkoutData = {
        ...workout,
        workoutExercises: [...workout.workoutExercises, newWe],
      };
      setWorkout(next);
      if (nativeWatchOffline) {
        await persistLocal(next, { t: "post_exercise", exerciseId: ex.id, clientWeId: weId });
        setAddingExercise(false);
        setPickerOpen(false);
        return;
      }
      await saveWorkoutSnapshot(workoutId, next, offlineOriginSession);
      await enqueueWorkoutOp(workoutId, { t: "post_exercise", exerciseId: ex.id, clientWeId: weId });
      await enqueueWorkoutOp(workoutId, {
        t: "post_set",
        clientWeId: weId,
        clientSetId: setId,
        isWarmup: false,
      });
      setPendingQueue(true);
      setAddingExercise(false);
      setPickerOpen(false);
      return;
    }

    setAddingExercise(true);
    const outcome = await writeOrQueue(
      (signal) =>
        fetch(`/api/workouts/${workoutId}/exercises`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ exerciseId: ex.id }),
          signal,
        }),
      // Server unreachable although "online": same local path as offline.
      () => handleAddExercise(ex, true),
      CREATE_WRITE
    );
    if (outcome.kind === "queued") return;
    if (outcome.kind === "failed" || !outcome.res.ok) {
      // Not queued on purpose (the server may have applied it): tell the user.
      toast.error(t("common.saveFailed"));
      setAddingExercise(false);
      return;
    }
    const json = await outcome.res.json();
    const weId = json.data?.id as string | undefined;
    if (weId) {
      await fetch(`/api/workouts/${workoutId}/exercises/${weId}/sets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({}),
      }).catch(() => {
        // The exercise exists; the first set can be added with "+ set".
      });
    }
    setAddingExercise(false);
    setPickerOpen(false);
    await loadWorkout();
  }

  async function addSet(weId: string, isWarmup?: boolean, forceLocal = false) {
    if (!workout) return;
    if (useLocalWrites || forceLocal) {
      const we = workout.workoutExercises.find((w) => w.id === weId);
      if (!we) return;
      const setId = crypto.randomUUID();
      let nextSets: WorkoutSetData[];
      if (isWarmup) {
        const shifted = we.sets.map((s) => ({ ...s, setNumber: s.setNumber + 1 }));
        const newSet: WorkoutSetData = {
          id: setId,
          setNumber: 1,
          reps: null,
          weight: null,
          rpe: null,
          isWarmup: true,
          isCompleted: false,
          completedAt: null,
        };
        nextSets = sortSetsForDisplay([newSet, ...shifted]).map((s, i) => ({
          ...s,
          setNumber: i + 1,
        }));
      } else {
        const newSet: WorkoutSetData = {
          id: setId,
          setNumber: we.sets.length + 1,
          reps: null,
          weight: null,
          rpe: null,
          isWarmup: false,
          isCompleted: false,
          completedAt: null,
        };
        nextSets = sortSetsForDisplay([...we.sets, newSet]);
      }
      const next: WorkoutData = {
        ...workout,
        workoutExercises: workout.workoutExercises.map((w) =>
          w.id === weId ? { ...w, sets: nextSets } : w
        ),
      };
      setWorkout(next);
      await persistLocal(next, {
        t: "post_set",
        clientWeId: weId,
        clientSetId: setId,
        isWarmup: !!isWarmup,
      });
      return;
    }
    const outcome = await writeOrQueue(
      (signal) =>
        fetch(`/api/workouts/${workoutId}/exercises/${weId}/sets`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(isWarmup ? { isWarmup: true } : {}),
          signal,
        }),
      // Server unreachable although "online": same local path as offline.
      () => addSet(weId, isWarmup, true),
      CREATE_WRITE
    );
    // Queued: the local path already showed and persisted the set.
    if (outcome.kind === "queued") return;
    if (outcome.kind === "failed" || !outcome.res.ok) {
      // Not queued on purpose (the server may have applied it): tell the user.
      toast.error(t("common.saveFailed"));
      return;
    }
    const json = (await outcome.res.json()) as {
      data: { set: Record<string, unknown>; sets?: Record<string, unknown>[] };
    };
    const payload = json.data;
    const setPayload = mapApiSet(payload.set as Record<string, unknown>);
    if (payload.sets) {
      replaceSetsForWe(
        weId,
        payload.sets.map((s) => mapApiSet(s as Record<string, unknown>))
      );
    } else {
      setWorkout((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          workoutExercises: prev.workoutExercises.map((we) =>
            we.id !== weId
              ? we
              : { ...we, sets: sortSetsForDisplay([...we.sets, setPayload]) }
          ),
        };
      });
    }
  }

  async function generateWarmups(weId: string) {
    if (!workout || workout.completedAt || generatingWarmupsRef.current) return;
    const exercise = workout.workoutExercises.find((we) => we.id === weId);
    const firstWorkingSet = exercise?.sets.find((set) => !set.isWarmup);
    if (!exercise || !firstWorkingSet) return;

    const manuallyEnteredTarget = (firstWorkingSet.weight ?? 0) > 0;
    const suggested = coaching[weId]?.suggestions[0];
    const automaticTarget = !manuallyEnteredTarget && suggested && suggested.weight > 0 ? suggested : null;
    const targetWeight = manuallyEnteredTarget ? firstWorkingSet.weight : automaticTarget?.weight;
    if (targetWeight == null) {
      toast.message(t("workouts.warmupTargetRequired"));
      return;
    }

    const ramp = buildWarmupRamp(targetWeight, weightUnit, exercise.exercise.equipment);
    if (ramp.length === 0) return;
    generatingWarmupsRef.current = true;
    setGeneratingWarmups(true);

    try {
      if (useLocalWrites) {
        const warmups: WorkoutSetData[] = ramp.map((draft, index) => ({
          id: crypto.randomUUID(),
          setNumber: index + 1,
          reps: draft.reps,
          weight: draft.weight,
          rpe: null,
          isWarmup: true,
          isCompleted: false,
          completedAt: null,
        }));
        const shiftedSets = exercise.sets.map((set) => ({
          ...set,
          setNumber: set.setNumber + warmups.length,
          ...(set.id === firstWorkingSet.id && automaticTarget
            ? { weight: automaticTarget.weight, reps: automaticTarget.reps }
            : {}),
        }));
        const next: WorkoutData = {
          ...workout,
          workoutExercises: workout.workoutExercises.map((we) =>
            we.id === weId ? { ...we, sets: [...warmups, ...shiftedSets] } : we
          ),
        };
        setWorkout(next);
        if (nativeWatchOffline) {
          await WatchConnectivity.updatePendingOfflineWorkout({ workoutJSON: JSON.stringify(next) });
          return;
        }
        await saveWorkoutSnapshot(workoutId, next, offlineOriginSession);
        if (automaticTarget) {
          await enqueueWorkoutOp(workoutId, {
            t: "patch_set",
            clientSetId: firstWorkingSet.id,
            body: { weight: automaticTarget.weight, reps: automaticTarget.reps },
          });
        }
        for (const warmup of warmups) {
          await enqueueWorkoutOp(workoutId, {
            t: "post_set",
            clientWeId: weId,
            clientSetId: warmup.id,
            isWarmup: true,
          });
          await enqueueWorkoutOp(workoutId, {
            t: "patch_set",
            clientSetId: warmup.id,
            body: { weight: warmup.weight, reps: warmup.reps },
          });
        }
        setPendingQueue(true);
        return;
      }

      if (automaticTarget) {
        const targetResponse = await fetch(`/api/workouts/${workoutId}/sets/${firstWorkingSet.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ weight: automaticTarget.weight, reps: automaticTarget.reps }),
        });
        if (!targetResponse.ok) {
          toast.error(t("workouts.generateWarmupsFailed"));
          return;
        }
      }

      // The API inserts each warm-up at position 1. Send the ramp backwards
      // so the resulting display order remains light → heavy (50/70/85%).
      for (const warmup of [...ramp].reverse()) {
        const response = await fetch(`/api/workouts/${workoutId}/exercises/${weId}/sets`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ ...warmup, isWarmup: true }),
        });
        if (!response.ok) {
          toast.error(t("workouts.generateWarmupsFailed"));
          break;
        }
      }
      await loadWorkout();
    } finally {
      generatingWarmupsRef.current = false;
      setGeneratingWarmups(false);
    }
  }

  async function removeExercise(weId: string) {
    if (!(await askConfirm(t("workouts.removeExerciseConfirm")))) return;
    if (useLocalWrites && workout) {
      const next: WorkoutData = {
        ...workout,
        workoutExercises: workout.workoutExercises.filter((we) => we.id !== weId),
      };
      setWorkout(next);
      await persistLocal(next, { t: "delete_we", clientWeId: weId });
      return;
    }
    const outcome = await writeOrQueue(
      (signal) =>
        fetch(`/api/workouts/${workoutId}/exercises/${weId}`, {
          method: "DELETE",
          credentials: "include",
          signal,
        }),
      async () => {
        // No local state to persist: signal failure so writeOrQueue does not
        // report "queued" for an op that was never stored.
        if (!workout) throw new Error("no_workout");
        const next: WorkoutData = {
          ...workout,
          workoutExercises: workout.workoutExercises.filter((we) => we.id !== weId),
        };
        setWorkout(next);
        await persistLocal(next, { t: "delete_we", clientWeId: weId });
      }
    );
    if (outcome.kind === "queued") return;
    await loadWorkout();
  }

  async function completeWorkout() {
    const { totalSets, completedSets } = workout ? summarizeWorkout(workout) : { totalSets: 0, completedSets: 0 };
    const open = totalSets - completedSets;
    const question =
      open === 0
        ? t("workouts.finishConfirm")
        : open === 1
          ? t("workouts.finishConfirmOpenOne")
          : t("workouts.finishConfirmOpenMany", { count: open });
    if (!(await askConfirm(question))) return;
    if (nativeWatchOffline && workout) {
      setCompleting(true);
      restTimer.stop();
      try {
        await WatchConnectivity.completePendingOfflineWorkout({ workoutId });
        notifyActiveWorkoutChanged();
        void clearWatchWorkoutState(workoutId);
        void hapticWorkoutCompleted();
        router.push(ROUTES.workouts);
      } catch {
        window.alert(t("workouts.finishFailed"));
      } finally {
        setCompleting(false);
      }
      return;
    }
    if (!workout) return;
    if (useLocalWrites && workout) {
      setCompleting(true);
      const completedAt = new Date().toISOString();
      const durationSeconds = Math.max(
        0,
        Math.floor((Date.now() - new Date(workout.startedAt).getTime()) / 1000)
      );
      const next: WorkoutData = { ...workout, completedAt, durationSeconds };
      // Reflect the completion locally first — this must not get stuck
      // behind the IndexedDB writes below throwing (e.g. a Dexie hiccup):
      // the workout is still "done" from the user's perspective even if
      // queuing the sync op fails, so don't leave the button hung silently.
      setWorkout(next);
      restTimer.stop();
      void hapticWorkoutCompleted();
      try {
        // Patch the Workouts list's own cache — and only THEN notify — so
        // a listener that reacts to the notification (workout-history-
        // list.tsx refetching) reads already-correct data instead of racing
        // an unawaited write. That cache only reflects what the server
        // last returned, which predates this offline completion entirely.
        await patchWorkoutListCacheEntry(workoutId, { completedAt, durationSeconds });
        await saveWorkoutSnapshot(workoutId, next, offlineOriginSession);
        await enqueueWorkoutOp(workoutId, { t: "complete_workout", completedAt });
        await addToExerciseHistoryCache(workoutAsHistory(next));
        setPendingQueue(true);
      } catch (err) {
        console.error("Failed to queue offline workout completion", err);
      } finally {
        notifyActiveWorkoutChanged();
        setCompleting(false);
      }
      // Without a connection a refresh would replace the finished workout with an error page.
      if (navigator.onLine) router.refresh();
      return;
    }
    setCompleting(true);
    try {
      const res = await fetch(`/api/workouts/${workoutId}/complete`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        window.alert(t("workouts.finishFailed"));
        return;
      }
      const json = (await res.json()) as {
        data?: { completedAt: string; durationSeconds: number };
        comparison?: {
          hasPrevious: boolean;
          previousVolume: number;
          currentVolume: number;
          volumeDelta: number;
          volumeDeltaPct: number | null;
        };
        newPersonalRecords?: number;
        records?: { exerciseName: string; weight: number; reps: number }[];
      };
      if (json.comparison) {
        setSummaryNote(workout?.notes ?? "");
        setCompletionSummary({
          ...json.comparison,
          records: json.records ?? [],
          nextTime: nextTimeIncreases(workout, history, weightUnit),
          durationSeconds: json.data?.durationSeconds ?? null,
        });
      }
      restTimer.stop();
      void syncTrainingCalendar();
      await addToExerciseHistoryCache(workoutAsHistory(workout));
      if (json.data) {
        // Same reasoning as the offline branch above — patch the Workouts
        // list's cache, and only THEN notify, so a listener that reacts to
        // the notification reads already-correct data instead of racing an
        // unawaited write.
        await patchWorkoutListCacheEntry(workoutId, {
          completedAt: json.data.completedAt,
          durationSeconds: json.data.durationSeconds,
        });
      }
      notifyActiveWorkoutChanged();
      void clearWatchWorkoutState(workoutId);
      if (json.newPersonalRecords && json.newPersonalRecords > 0) {
        void hapticPersonalRecord();
      } else {
        void hapticWorkoutCompleted();
      }
      await loadWorkout({ silent: true });
      router.refresh();
    } catch (err) {
      console.error("Failed to complete workout", err);
      window.alert(t("workouts.finishFailed"));
    } finally {
      setCompleting(false);
    }
  }

  /// Wall-clock ms of the last restTimer.start() call, regardless of which
  /// of the two trigger paths below caused it — guards against starting the
  /// timer twice for the *same* completion (this component's own
  /// onSetCompleted fires immediately; the poll-based detector below sees
  /// that same now-completed set a moment later and would otherwise treat
  /// it as a second, distinct completion). Only affects this page's own
  /// timer UI/notifications/Live Activity — the value the Watch sees is
  /// computed purely from workout data (see computeRestTimerEndsAt in
  /// watch-connectivity.ts), not tracked here at all anymore.
  const lastRestTimerStartAtRef = useRef(0);

  function startRestTimer(seconds = defaultRestSeconds) {
    const now = Date.now();
    if (now - lastRestTimerStartAtRef.current < 1500) return;
    lastRestTimerStartAtRef.current = now;
    restTimer.start(seconds, { onExpire: fireRestDone, workoutId: workout?.id });
  }

  /**
   * Same as startRestTimer(), but for a completion this component only
   * learned about after the fact (the poll-detector below, currently the
   * only caller) — starting fresh from "now" here would restart the full
   * countdown from whatever moment the phone happened to poll, even if the
   * set was actually completed (and its rest period already running, e.g.
   * on the Watch) well before that. Reported as "opening the app retriggers
   * the timer." Derives the same absolute endsAt computeRestTimerEndsAt
   * gives the Watch, then expresses it as "seconds from now" so it lands on
   * that same wall-clock moment regardless of when this fires.
   */
  function startRestTimerFromServerAnchor(w: WorkoutData) {
    const now = Date.now();
    if (now - lastRestTimerStartAtRef.current < 1500) return;
    const endsAtSeconds = computeRestTimerEndsAt(w);
    if (endsAtSeconds == null) return;
    lastRestTimerStartAtRef.current = now;
    const totalDuration = latestRestAnchor(w).durationSeconds;
    const secondsUntilEnd = Math.max(1, Math.round(endsAtSeconds - now / 1000));
    restTimer.start(secondsUntilEnd, {
      onExpire: fireRestDone,
      workoutId: w.id,
      totalDurationSeconds: totalDuration,
    });
  }

  function onSetCompleted(weId: string, setId: string) {
    if (!workout) return;
    // This render may not know yet that the set is ticked.
    const after = patchSetInWorkout(workout, setId, {}, true);
    if (isActive && planFinished(after)) {
      restTimer.stop();
    } else if (isActive && shouldRestAfterExercise(workout, weId)) {
      // Per-exercise rest from the plan (e.g. 4 min squats, 90 s raises).
      const we = workout.workoutExercises.find((item) => item.id === weId);
      const rest = we?.restSeconds ?? defaultRestSeconds;
      const isWarmup = we?.sets.find((s) => s.id === setId)?.isWarmup;
      startRestTimer(isWarmup ? Math.min(rest, WARMUP_REST_SECONDS) : rest);
    }
    void pushWatchWorkoutState();
  }

  /**
   * Pushes the full workout (exercises + sets) to the paired Apple Watch
   * (see PhoneWorkoutObserver.swift on the Watch side), so its KraftLoggingView
   * mirror stays in sync with every set logged on the phone. Also fires once
   * on mount/workout-load below so opening the workout page — which happens
   * right after starting a workout — is enough to get the Watch synced,
   * without waiting for the first set to complete.
   */
  async function pushWatchWorkoutState() {
    if (!workout) return;
    await syncActiveWorkoutToWatch(workout, history, weightUnit);
  }

  useEffect(() => {
    if (!isActive) return;
    void pushWatchWorkoutState();
    // Deliberately depends on the whole `workout` object, not just its id —
    // loadWorkout below produces a fresh object on every poll tick, so this
    // re-pushes to the Watch whenever anything changed server-side,
    // including a set logged *on* the Watch (which lands via REST, gets
    // picked up by the next poll, and is pushed straight back — the Watch's
    // own optimistic update just gets confirmed with the same values).
    // `history` is also a dep so the Watch gets last-session hints as
    // soon as that separate fetch resolves, instead of waiting for the next
    // poll tick to happen to re-push.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout, isActive, history]);

  /**
   * Detects a set completed by something other than this component's own
   * onSetCompleted() — in practice, that's only the Watch: its logSet
   * request PATCHes the API directly, bypassing this page's React state
   * entirely, so the *only* way this component learns about it is the next
   * poll tick. When that happens, start the rest timer here too — the same
   * "completing a set starts the rest timer" behavior the phone gets
   * immediately, just arriving within one poll interval instead of instantly.
   */
  const knownCompletedSetIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!workout) return;
    const nowCompleted = new Set<string>();
    for (const we of workout.workoutExercises) {
      for (const s of we.sets) {
        if (s.isCompleted) nowCompleted.add(s.id);
      }
    }
    const known = knownCompletedSetIdsRef.current;
    // First run after mount just establishes the baseline — a workout
    // opened mid-session shouldn't retroactively fire the rest timer for
    // sets that were already done before this page ever loaded.
    if (known != null && isActive) {
      const hasNewCompletion = [...nowCompleted].some((id) => !known.has(id));
      if (hasNewCompletion) {
        startRestTimerFromServerAnchor(workout);
        void pushWatchWorkoutState();
      }
    }
    knownCompletedSetIdsRef.current = nowCompleted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout, isActive]);

  // Keeps both devices converged in near-real-time: a set logged on the
  // phone reaches the Watch via the effect above almost immediately, and a
  // set logged on the Watch reaches the phone via this poll within ~1s.
  useEffect(() => {
    if (!isActive) return;
    // In-flight guard + 10s abort: a slow server must not stack requests.
    const poll = createGuardedPoll((signal) => loadWorkout({ silent: true, signal }));
    const interval = setInterval(() => {
      void poll();
    }, 1000);
    return () => clearInterval(interval);
  }, [isActive, loadWorkout]);

  async function deleteCompletedWorkout() {
    if (!workout?.completedAt) return;
    if (!(await askConfirm(t("workouts.deleteCompletedConfirm")))) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      window.alert(t("workouts.deleteCompletedOffline"));
      return;
    }
    setDeletingWorkout(true);
    try {
      const res = await fetch(`/api/workouts/${workoutId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        window.alert(j.error ?? t("workouts.deleteCompletedFailed"));
        return;
      }
      try {
        await purgeWorkoutLocal(workoutId);
      } catch {
        /* ignore IDB */
      }
      // A Watch workout also leaves a native App-Group receipt (terminal
      // queue / recent-completed backstop). Without clearing it, the list's
      // mergeOfflineWorkouts keeps rendering the just-deleted workout as a
      // frozen "SYNC" row forever, since its server id can no longer be
      // confirmed against the workouts list. Best-effort, native only.
      if (Capacitor.isNativePlatform()) {
        try {
          await WatchConnectivity.forgetWatchOfflineWorkout({ workoutId });
        } catch {
          /* ignore — no native receipt for this workout */
        }
      }
      router.push(ROUTES.workouts);
      router.refresh();
    } finally {
      setDeletingWorkout(false);
    }
  }

  /** Closes the finish dialog, saving the note first when one was written. False when saving failed (dialog stays open). */
  async function closeSummary(): Promise<boolean> {
    const note = summaryNote.trim();
    if (note && note !== (workout?.notes ?? "").trim()) {
      setSavingSummaryNote(true);
      try {
        const res = await fetch(`/api/workouts/${workoutId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ notes: note }),
        });
        if (res.ok) {
          setWorkout((w) => (w ? { ...w, notes: note } : w));
          toast.success(t("workouts.summaryNoteSaved"));
        } else {
          toast.error(t("common.saveFailed"));
          return false;
        }
      } catch {
        toast.error(t("common.saveFailed"));
        return false;
      } finally {
        setSavingSummaryNote(false);
      }
    }
    setCompletionSummary(null);
    return true;
  }

  async function cancelWorkout() {
    if (!workout || workout.completedAt) return;
    if (!(await askConfirm(t("workouts.cancelWorkoutConfirm")))) return;

    setCancelling(true);
    restTimer.stop();
    // Clear the paired Watch's mirrored workout too — otherwise cancelling
    // here strands the Watch in a KraftLoggingView for a workout that no
    // longer exists (the complete path already does this; cancel didn't).
    void clearWatchWorkoutState(workoutId);

    if (nativeWatchOffline) {
      try {
        await WatchConnectivity.cancelPendingOfflineWorkout({ workoutId });
        notifyActiveWorkoutChanged();
        window.location.href = ROUTES.workouts;
      } catch {
        window.alert(t("workouts.cancelWorkoutFailed"));
        setCancelling(false);
      }
      return;
    }

    // Offline / local-writes path: just wipe IndexedDB and queue, then navigate
    if (useLocalWrites || offlineOriginSession) {
      try {
        await purgeWorkoutLocal(workoutId);
      } catch {
        /* ignore IDB errors */
      }
      notifyActiveWorkoutChanged();
      // Full-page nav so SW can serve the cached shell while offline
      window.location.href = ROUTES.workouts;
      return;
    }

    // Online path: delete via API
    try {
      const res = await fetch(`/api/workouts/${workoutId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        window.alert(j.error ?? t("workouts.cancelWorkoutFailed"));
        setCancelling(false);
        return;
      }
      try { await purgeWorkoutLocal(workoutId); } catch { /* ignore */ }
      notifyActiveWorkoutChanged();
      router.push(ROUTES.workouts);
      router.refresh();
    } catch {
      window.alert(t("workouts.cancelWorkoutFailed"));
      setCancelling(false);
    }
  }

  if (loading || rekeyRedirecting) {
    return (
      <div className="space-y-4" aria-hidden>
        <div className="skeleton h-80 !rounded-[32px]" />
        <div className="skeleton h-56" />
        <div className="skeleton h-56" />
      </div>
    );
  }

  if (error || !workout) {
    const isOfflineError = !netOnline || error === t("workouts.offlineNoSnapshot");
    return (
      <div className="max-w-xl space-y-5">
        <BackButton href={ROUTES.workouts} />
        <h1 className="page-title">{isOfflineError ? t("workouts.offlineTitle") : t("workouts.workoutFallback")}</h1>
        <p className="text-lg text-ink2">
          {isOfflineError ? t("workouts.offlineHint") : (error ?? t("workouts.notFound"))}
        </p>
        {isOfflineError ? (
          <Link href={ROUTES.newWorkout} className={buttonVariants({ size: "lg" })}>
            {t("workouts.offlineStart")}
          </Link>
        ) : null}
      </div>
    );
  }

  const progress = summarizeWorkout(workout);
  const name = workout.name?.trim() || t("workouts.workoutFallback");
  const tone = splitTone(workout.name);
  const reviseToggle = !useLocalWrites ? (
    <Button
      variant="secondary"
      className="w-full sm:w-auto"
      type="button"
      onClick={() => setReviseCompletedSets((v) => !v)}
    >
      {reviseCompletedSets ? t("workouts.doneEditingSets") : t("workouts.editCompletedSets")}
    </Button>
  ) : null;

  return (
    <div className="tone space-y-4 lg:space-y-6" style={toneVars(tone)}>
      <header className="field p-4 sm:p-8 lg:p-10">
        <div className="flex items-center justify-between gap-3">
          <Link href={ROUTES.workouts} className="field-btn" data-icon aria-label={t("workouts.backNavLong")}>
            <ArrowLeft className="h-5 w-5" />
          </Link>
          {/* On a phone the clock sits in this row, so the first set is on screen from the start. */}
          {isActive ? (
            <p className="font-display text-[1.75rem] leading-none font-extrabold sm:hidden">{elapsedLabel}</p>
          ) : null}
          {isActive ? (
            <button
              type="button"
              className="field-btn"
              data-solid
              onClick={completeWorkout}
              disabled={completing || cancelling}
              aria-label={t("workouts.finishWorkout")}
            >
              {completing ? t("workouts.finishing") : t("workouts.finishShort")}
            </button>
          ) : workout.completedAt ? (
            <div className="flex items-center gap-2">
              <WorkoutShareButton workout={workout} weightUnit={weightLabel} />
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<button type="button" className="field-btn" data-icon aria-label={t("workouts.moreActions")} />}
                >
                  <MoreHorizontal className="h-5 w-5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  {!useLocalWrites ? (
                    <DropdownMenuItem onClick={() => setReviseCompletedSets((v) => !v)}>
                      {reviseCompletedSets ? t("workouts.doneEditingSets") : t("workouts.editCompletedSets")}
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={deletingWorkout}
                    onClick={() => void deleteCompletedWorkout()}
                  >
                    <Trash2 className="mr-1 h-4 w-4" />
                    {deletingWorkout ? t("workouts.deletingWorkout") : t("workouts.deleteCompleted")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : null}
        </div>

        <div className="mt-4 sm:mt-6 lg:mt-10">
          {workout.completedAt ? (
            <FitTitle max={148}>{name}</FitTitle>
          ) : (
            <>
              <h1 className="sr-only">{name}</h1>
              <div
                className="fit-title fit-title-input"
                style={{ ["--len" as string]: Math.max(5, nameDraft.length || 12), ["--max" as string]: "clamp(2rem, 15vw, 120px)" }}
              >
                <input
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onBlur={saveName}
                  disabled={savingName}
                  placeholder={t("workouts.workoutNamePlaceholder")}
                  aria-label={t("workouts.workoutNamePlaceholder")}
                  className="big-field"
                />
              </div>
            </>
          )}
          <p className="mt-1 text-[1.0625rem] font-semibold">
            {formatShortDate(workout.startedAt)}
            {workout.completedAt ? `, ${formatDuration(workout.durationSeconds)}` : ""}
          </p>
        </div>

        <div className="mt-4 grid items-end gap-6 sm:mt-8 sm:grid-cols-[1fr_auto]">
          {workout.workoutExercises.length > 0 ? (
            <WorkoutProgressBar
              exercises={exerciseIds
                .map((id) => workout.workoutExercises.find((we) => we.id === id))
                .filter((we): we is WorkoutExerciseData => !!we)}
              progress={progress}
              weightLabel={weightLabel}
              hue={tone.ink}
            />
          ) : (
            <span />
          )}
          {isActive ? (
            <p className="font-display text-6xl leading-none font-extrabold max-sm:hidden lg:text-8xl">
              {elapsedLabel}
            </p>
          ) : null}
        </div>
      </header>

      {workout.completedAt && workout.notes?.trim() ? (
        <p className="max-w-[60ch] px-1 py-3 text-xl leading-snug font-medium whitespace-pre-line">
          {workout.notes}
        </p>
      ) : null}

      {/* Day flagged "Cardio danach": still offered for a while after finishing (also after an offline finish, which has no summary dialog). */}
      {workout.completedAt && workout.cardioAfter && cardioOfferOpen ? <CardioAfterPicker /> : null}

      {workout.completedAt && reviseCompletedSets ? (
        // While correcting, the way out stays visible (not hidden in the menu).
        <div className="sticky top-2 z-10">{reviseToggle}</div>
      ) : null}

      {useLocalWrites && isActive ? (
        <p className="rounded-[20px] bg-[#ffc21a] px-4 py-3 text-[0.9375rem] font-medium text-[#0b0c0f]" role="status">
          {t("workouts.offlineModeBanner")}
        </p>
      ) : null}

      {workout.workoutExercises.length === 0 ? (
        <div className="space-y-5 px-1 py-8">
          <p className="section-title max-w-md">{t("workouts.emptyExercises")}</p>
          {isActive && (
            <Button size="lg" onClick={() => setPickerOpen(true)}>
              <Plus />
              {t("workouts.addExercise")}
            </Button>
          )}
        </div>
      ) : (
        <div className={cn("space-y-3", !isActive && "lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0")}>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={exerciseIds} strategy={verticalListSortingStrategy}>
              {exerciseIds
                .map((id) => workout.workoutExercises.find((we) => we.id === id))
                .filter((we): we is WorkoutExerciseData => !!we)
                .map((we) => (
                  <SortableExerciseCard
                    key={we.id}
                    we={we}
                    isActive={!!isActive}
                    workoutId={workoutId}
                    weightLabel={weightLabel}
                    weightUnit={weightUnit}
                    useLocalWrites={useLocalWrites}
                    previousSets={history[we.exercise.id]?.[0]?.sets}
                    coaching={coaching[we.id]}
                    onRemove={removeExercise}
                    onGroupWithNext={groupWithNext}
                    onUngroup={ungroupExercise}
                    canGroupWithNext={(() => {
                      const index = exerciseIds.indexOf(we.id);
                      const next = workout.workoutExercises.find((item) => item.id === exerciseIds[index + 1]);
                      return index >= 0 && !!next && !(we.supersetGroup != null && next.supersetGroup === we.supersetGroup);
                    })()}
                    onAddSet={addSet}
                    onGenerateWarmups={generateWarmups}
                    generatingWarmups={generatingWarmups}
                    onMergeSet={mergeSet}
                    onRemoveSet={removeSetFromWe}
                    onSetCompleted={onSetCompleted}
                    patchSetOffline={patchSetOffline}
                    deleteSetOffline={deleteSetOffline}
                    t={t}
                    reviseCompletedSets={reviseCompletedSets}
                  />
                ))}
            </SortableContext>
          </DndContext>

          {isActive && (
            <Button variant="secondary" size="lg" className="w-full" onClick={() => setPickerOpen(true)}>
              <Plus />
              {t("workouts.addExercise")}
            </Button>
          )}
        </div>
      )}

      {isActive ? (
        <div className="space-y-2 pt-8">
          <Button
            className="w-full"
            size="lg"
            onClick={completeWorkout}
            disabled={completing || cancelling}
          >
            <Check />
            {completing ? t("workouts.finishing") : t("workouts.finishWorkout")}
          </Button>
          {/* Fixing a checkmarked set mid-workout, not only after finishing. */}
          {reviseToggle}
          <Button
            variant="ghost"
            className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => void cancelWorkout()}
            disabled={completing || cancelling}
          >
            <X />
            {cancelling ? t("workouts.cancellingWorkout") : t("workouts.cancelWorkout")}
          </Button>
          <details className="mx-auto max-w-prose px-1 pt-2 text-sm text-ink2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center font-medium underline-offset-4 hover:underline">
              {t("workouts.timerInfo")}
            </summary>
            <div className="mt-2 space-y-1">
              <p>{t("workouts.timerTrackingHint")}</p>
              <p>{t("workouts.restTimerBackgroundHint")}</p>
            </div>
          </details>
        </div>
      ) : null}

      <ExercisePickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onSelect={handleAddExercise}
        loading={addingExercise}
      />

      <Dialog
        open={!!completionSummary}
        onOpenChange={(open) => {
          if (!open) void closeSummary();
        }}
      >
        {/* Focus the done button, not the note field: on a phone a focused
            textarea would pop the keyboard over the summary. */}
        <DialogContent className="tone p-3 pb-0 sm:max-w-lg sm:pb-0" style={toneVars(tone)} initialFocus={summaryDoneRef} showCloseButton={false}>
          {completionSummary ? (
            <div className="space-y-4">
              <div className="field !rounded-[24px] p-5">
                <DialogTitle className="fit-title !pr-0" style={{ ["--len" as string]: 8, ["--max" as string]: "72px" }}>
                  <span>{t("workouts.summaryHeadline")}</span>
                </DialogTitle>
                <DialogDescription className="mt-2 text-[1.0625rem] font-semibold text-tone-ink">
                  {t("workouts.sessionSummaryTitle")}
                </DialogDescription>
                <BarbellSide
                  className="mt-4 !h-14 sm:mt-6 sm:!h-20"
                  plates={workout.workoutExercises.map((we) => ({ key: we.id, hue: tone.ink, title: we.exercise.name }))}
                />
                <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4">
                  <div className="col-span-2">
                    <dd className="font-display text-5xl leading-none font-extrabold">
                      <CountUp value={Math.round(completionSummary.currentVolume)} /> {weightLabel}
                    </dd>
                    <dt className="mt-1.5 text-[0.9375rem] leading-snug font-semibold text-pretty">
                      {t("workouts.summaryVolume")}
                      {completionSummary.hasPrevious
                        ? `, ${completionSummary.volumeDelta >= 0 ? "+" : ""}${Math.round(completionSummary.volumeDelta).toLocaleString(locale)} ${weightLabel}${
                            completionSummary.volumeDeltaPct != null
                              ? ` (${completionSummary.volumeDeltaPct > 0 ? "+" : ""}${completionSummary.volumeDeltaPct.toLocaleString(locale, { maximumFractionDigits: 0 })} %)`
                              : ""
                          } ${t("workouts.summaryVsLast")}`
                        : ""}
                    </dt>
                  </div>
                  <div>
                    <dd className="font-display text-3xl leading-none font-extrabold">
                      <CountUp value={progress.completedSets} />
                    </dd>
                    <dt className="mt-1.5 font-semibold">{t("workouts.summarySets")}</dt>
                  </div>
                  <div>
                    <dd className="font-display text-3xl leading-none font-extrabold">
                      {formatDuration(completionSummary.durationSeconds ?? workout.durationSeconds)}
                    </dd>
                    <dt className="mt-1.5 font-semibold">{t("workouts.summaryDuration")}</dt>
                  </div>
                </dl>
              </div>
              <div className="space-y-4">
              {!completionSummary.hasPrevious ? (
                <p className="text-ink2">{t("workouts.sessionSummaryNoPrevious")}</p>
              ) : null}
              {completionSummary.records && completionSummary.records.length > 0 ? (
                <div>
                  <h3 className="section-title">{t("workouts.summaryRecords")}</h3>
                  <ul className="mt-2 space-y-1">
                    {completionSummary.records.map((r, i) => (
                      <li key={`${r.exerciseName}-${i}`} className="flex min-h-12 items-center gap-3">
                        <Plate tone={tone} label="PR" className="h-10 w-10" />
                        <span className="min-w-0 flex-1 truncate font-semibold">{r.exerciseName}</span>
                        <span className="shrink-0 font-bold tabular-nums">
                          {r.weight.toLocaleString()} {weightLabel} × {r.reps}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {completionSummary.nextTime.length > 0 ? (
                <div>
                  <h3 className="section-title">{t("workouts.summaryNextTime")}</h3>
                  <ul className="mt-2">
                    {completionSummary.nextTime.map((item) => (
                      <li key={item.exerciseId} className="flex min-h-10 items-center gap-3">
                        <span className="min-w-0 flex-1 truncate font-semibold">{item.name}</span>
                        <span className="shrink-0 font-bold tabular-nums">
                          {item.weight.toLocaleString(locale)} {weightLabel} × {item.reps}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {workout.cardioAfter ? <CardioAfterPicker beforeStart={closeSummary} /> : null}
              <Textarea
                value={summaryNote}
                onChange={(e) => setSummaryNote(e.target.value)}
                placeholder={t("workouts.summaryNotePlaceholder")}
                maxLength={1000}
                rows={2}
              />
              {/* Sticky: it has the focus, and must not scroll the headline away to be seen. */}
              <div className="sticky bottom-0 z-10 bg-popover pt-1 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
              <Button
                ref={summaryDoneRef}
                className="w-full"
                size="lg"
                disabled={savingSummaryNote}
                onClick={() => void closeSummary()}
              >
                {summaryNote.trim() && summaryNote.trim() !== (workout.notes ?? "").trim()
                  ? t("workouts.summaryNoteSave")
                  : t("workouts.summaryDone")}
              </Button>
              </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!confirmState}
        onOpenChange={(open) => {
          if (!open) {
            confirmState?.resolve(false);
            setConfirmState(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{confirmState?.message}</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                confirmState?.resolve(false);
                setConfirmState(null);
              }}
            >
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => {
                confirmState?.resolve(true);
                setConfirmState(null);
              }}
            >
              {t("common.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
