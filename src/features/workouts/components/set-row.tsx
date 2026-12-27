"use client";

import { memo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Check, Minus, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n-provider";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { WorkoutSetData } from "@/features/workouts/workout-types";
import { hapticSetCompleted, hapticPersonalRecord } from "@/lib/native/haptics";
import { celebratePersonalRecord } from "@/lib/pr-celebration";
import { perSideSummary } from "@/features/tools/plate-math";
import { LoadedSide } from "@/components/plate/loaded-side";
import { writeOrQueue } from "@/lib/offline/write-or-queue";

/** One shared id: repeated failures (stepper taps) replace the toast instead of stacking. */
const SAVE_FAILED_TOAST_ID = "set-save-failed";

function parseLocaleDecimal(raw: string): number | null {
  const t = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

function parseRepsInput(raw: string): number | null {
  const n = parseLocaleDecimal(raw);
  if (n == null) return null;
  const r = Math.round(n);
  if (r < 0 || r > 999) return null;
  return r;
}

interface SetRowProps {
  set: WorkoutSetData;
  workoutId: string;
  weightUnitLabel?: string;
  /** Allow editing weight/reps after set was marked complete (past session correction). */
  unlockCompleted?: boolean;
  /** Fallback when DELETE fails (state sync). Not used for PATCH failures: typed values must stay. */
  onRefresh?: () => void;
  onComplete: () => void;
  disabled?: boolean;
  /** Shown under inputs (last session reference). */
  previousHint?: string | null;
  /** A conservative, user-applied next-set recommendation. */
  progressionSuggestion?: { weight: number; reps: number } | null;
  /** Online: merge server set into parent state without full reload */
  onMergeSet?: (set: WorkoutSetData) => void;
  /** Online: remove set from parent state after DELETE */
  onRemoveSet?: () => void;
  offlineHandlers?: {
    patchSet: (body: Record<string, unknown>, complete: boolean) => Promise<void>;
    deleteSet: () => Promise<void>;
  };
  /** Online mode only: persist the write via the offline queue when the
   *  request fails (network error, timeout, 5xx) although the browser claims
   *  to be online. Without it a failed write is not stored. */
  queueFallback?: {
    patchSet: (body: Record<string, unknown>, complete: boolean) => Promise<void>;
    deleteSet: () => Promise<void>;
  };
  /** The next open set of its exercise: gets the quick-entry toolbar. */
  isNext?: boolean;
  /** Values of the set right above (same exercise, this workout). */
  prevSetValues?: { setNumber: number; weight: number | null; reps: number | null } | null;
  /** The weight jump this exercise allows (dumbbells, machine stacks, …). */
  weightStep?: number;
  /** Show the per-side plate breakdown (barbell exercises). */
  isBarbell?: boolean;
}

const RPE_VALUES = [6, 7, 8, 9, 10] as const;

function formatNumber(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export const SetRow = memo(function SetRow({
  set,
  workoutId,
  weightUnitLabel = "kg",
  unlockCompleted = false,
  onRefresh,
  onComplete,
  disabled,
  previousHint,
  progressionSuggestion,
  onMergeSet,
  onRemoveSet,
  offlineHandlers,
  queueFallback,
  isNext = false,
  prevSetValues,
  weightStep: exerciseStep,
  isBarbell = false,
}: SetRowProps) {
  const { t } = useI18n();
  const [reps, setReps] = useState(set.reps?.toString() ?? "");
  const [weight, setWeight] = useState(set.weight?.toString() ?? "");
  const [rpe, setRpe] = useState<number | null>(set.rpe ?? null);
  // Guards double-completion only. An in-flight save must NOT disable the checkmark:
  // tapping it while an input is focused first fires that input's blur
  // save, which would disable the button before its click lands — the tap
  // was silently lost and users had to tap twice.
  const completingRef = useRef(false);
  // Saves can now overlap (blur save + completion). Only the newest
  // request's response may be merged, so a slower plain save can't revert
  // a just-completed set to "not done".
  const saveSeqRef = useRef(0);

  // Re-seed the inputs from props only when this row starts representing a
  // *different* set (id change) — not on every prop update. The active-workout
  // poll refreshes the `set` object every second; syncing on set.reps/set.weight
  // (the old effect) both tripped React 19's set-state-in-effect rule and, worse,
  // wiped out whatever the user was mid-typing each time a poll landed. Adjusting
  // state during render keyed on set.id is React's recommended pattern here.
  const [seededSetId, setSeededSetId] = useState(set.id);
  const [seededCompleted, setSeededCompleted] = useState(set.isCompleted);
  if (seededSetId !== set.id) {
    setSeededSetId(set.id);
    setSeededCompleted(set.isCompleted);
    setReps(set.reps?.toString() ?? "");
    setWeight(set.weight?.toString() ?? "");
    setRpe(set.rpe ?? null);
  } else if (set.isCompleted && !seededCompleted && reps.trim() === "" && weight.trim() === "") {
    // A set logged elsewhere (the Watch, via its own direct PATCH — this
    // page only learns about it on the next poll) while this row was
    // already mounted with empty inputs, because the phone had never
    // logged this set itself, used to leave weight/reps blank here forever
    // despite the set now holding real values — the id never changed, so
    // the branch above never fired. Only resyncs when both inputs are
    // still blank, so it can never clobber something the phone user is
    // mid-typing here.
    setSeededCompleted(true);
    setReps(set.reps?.toString() ?? "");
    setWeight(set.weight?.toString() ?? "");
  }

  async function saveSet(
    complete = false,
    values: { weight?: number; reps?: number } = {}
  ) {
    // Safety net for the checkmark button's disabled state above — never
    // mark a set done with literally nothing entered, regardless of caller.
    const repsValue = values.reps?.toString() ?? reps;
    const weightValue = values.weight?.toString() ?? weight;
    if (complete && repsValue.trim() === "" && weightValue.trim() === "") return;
    if (complete) {
      if (completingRef.current) return;
      completingRef.current = true;
    }
    try {
      await persistSet(complete, repsValue, weightValue);
    } catch {
      // Unexpected error (e.g. unreadable response): never a silent
      // unhandled rejection; the typed values stay in the inputs.
      toast.error(t("common.saveFailed"), { id: SAVE_FAILED_TOAST_ID });
    } finally {
      if (complete) completingRef.current = false;
    }
  }

  async function persistSet(complete: boolean, repsValue: string, weightValue: string) {
    const data: Record<string, unknown> = {};
    const rN = parseRepsInput(repsValue);
    if (rN != null) data.reps = rN;
    const wN = parseLocaleDecimal(weightValue);
    if (wN != null) data.weight = wN;
    // Send RPE only when it changed, including clearing it (null).
    if (rpe !== (set.rpe ?? null)) data.rpe = rpe;
    if (complete) data.isCompleted = true;

    if (offlineHandlers) {
      await offlineHandlers.patchSet(data, complete);
      if (complete) {
        void hapticSetCompleted();
        onComplete();
      }
      return;
    }

    const seq = ++saveSeqRef.current;
    // Network dropped / server asleep while navigator.onLine still claims
    // online: store the write in the offline queue instead of losing it.
    const outcome = await writeOrQueue(
      (signal) =>
        fetch(`/api/workouts/${workoutId}/sets/${set.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(data),
          signal,
        }),
      queueFallback ? () => queueFallback.patchSet(data, complete) : undefined
    );
    if (outcome.kind === "queued") {
      if (complete) {
        void hapticSetCompleted();
        onComplete();
      }
      return;
    }
    if (outcome.kind === "failed") {
      // Not stored anywhere (no queue fallback, or queueing failed too):
      // tell the user and keep the typed values so they can save again.
      toast.error(t("common.saveFailed"), { id: SAVE_FAILED_TOAST_ID });
      return;
    }
    const res = outcome.res;

    if (res.ok) {
      const json = (await res.json()) as {
        data?: WorkoutSetData;
        personalRecord?: boolean;
      };
      if (json.data && seq === saveSeqRef.current) onMergeSet?.(json.data);
      if (complete) {
        if (json.personalRecord) {
          void hapticPersonalRecord();
          celebratePersonalRecord();
          toast.success(t("workouts.newPrToast"), {
            description: t("workouts.newPrToastDesc", {
              weight: json.data?.weight ?? "",
              unit: weightUnitLabel,
              reps: json.data?.reps ?? "",
            }),
          });
        } else {
          void hapticSetCompleted();
        }
        onComplete();
      }
    } else {
      // Rejected (4xx/5xx): do NOT reload the server state, that would
      // overwrite what the user typed. Keep the inputs, tell the user.
      toast.error(t("common.saveFailed"), { id: SAVE_FAILED_TOAST_ID });
    }
  }

  async function deleteSet() {
    if (offlineHandlers) {
      await offlineHandlers.deleteSet();
      return;
    }
    const outcome = await writeOrQueue(
      (signal) =>
        fetch(`/api/workouts/${workoutId}/sets/${set.id}`, {
          method: "DELETE",
          credentials: "include",
          signal,
        }),
      queueFallback ? () => queueFallback.deleteSet() : undefined
    );
    if (outcome.kind === "queued") return;
    if (outcome.kind === "failed") {
      toast.error(t("common.saveFailed"), { id: SAVE_FAILED_TOAST_ID });
      onRefresh?.();
      return;
    }
    if (outcome.res.ok) {
      onRemoveSet?.();
    } else {
      toast.error(t("common.saveFailed"), { id: SAVE_FAILED_TOAST_ID });
      onRefresh?.();
    }
  }

  const inputsLocked =
    disabled || (set.isCompleted && !unlockCompleted);

  // Guards against completing a set with nothing entered — e.g. right after
  // the app relaunches mid-workout, these inputs seed from set.weight/reps
  // (still null if this set was never actually saved before), and a stray
  // tap on the checkmark used to silently mark it done with no data at all.
  const hasAnyValue = reps.trim() !== "" || weight.trim() !== "";

  // What one tap on "done" logs: the typed values, else the suggestion that is shown in
  // the empty fields. The button spells it out, so nothing is logged unseen.
  const entry = {
    weight: parseLocaleDecimal(weight) ?? progressionSuggestion?.weight ?? null,
    reps: parseRepsInput(reps) ?? progressionSuggestion?.reps ?? null,
  };
  function completeWithEntry() {
    const missing = {
      ...(parseLocaleDecimal(weight) == null && entry.weight != null ? { weight: entry.weight } : {}),
      ...(parseRepsInput(reps) == null && entry.reps != null ? { reps: entry.reps } : {}),
    };
    if (missing.weight != null) setWeight(formatNumber(missing.weight));
    if (missing.reps != null) setReps(String(missing.reps));
    void saveSet(true, missing);
  }

  function applyProgressionSuggestion() {
    if (!progressionSuggestion) return;
    setWeight(progressionSuggestion.weight.toString());
    setReps(progressionSuggestion.reps.toString());
    void saveSet(false, progressionSuggestion);
  }

  const showToolbar = isNext && !set.isCompleted && !disabled && !inputsLocked;
  const isLb = weightUnitLabel === "lb";
  const weightStep = exerciseStep ?? (isLb ? 5 : 2.5);

  /** Base for a stepper tap: what's typed, else the suggestion, else the set above. */
  function bumpWeight(delta: number) {
    const base =
      parseLocaleDecimal(weight) ?? progressionSuggestion?.weight ?? prevSetValues?.weight ?? 0;
    const next = Math.max(0, base + delta);
    setWeight(formatNumber(next));
    void saveSet(false, { weight: next });
  }
  function bumpReps(delta: number) {
    const base = parseRepsInput(reps) ?? progressionSuggestion?.reps ?? prevSetValues?.reps ?? 0;
    const next = Math.max(0, base + delta);
    setReps(String(next));
    void saveSet(false, { reps: next });
  }
  function copyPrevSet() {
    if (!prevSetValues) return;
    if (prevSetValues.weight != null) setWeight(formatNumber(prevSetValues.weight));
    if (prevSetValues.reps != null) setReps(String(prevSetValues.reps));
    void saveSet(false, {
      ...(prevSetValues.weight != null ? { weight: prevSetValues.weight } : {}),
      ...(prevSetValues.reps != null ? { reps: prevSetValues.reps } : {}),
    });
  }
  const numberFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const valuesOf = (w: number | null, r: number | null) =>
    `${w != null ? numberFmt.format(w) : "–"} × ${r ?? "–"}`;
  const stepLabel = numberFmt.format(weightStep);
  const title = set.isWarmup ? t("workouts.warmupSet") : t("workouts.setLabel", { n: set.setNumber });

  const weightInput = (className: string) => (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={t("workouts.setWeightAria", { n: set.setNumber, unit: weightUnitLabel })}
      placeholder={progressionSuggestion ? numberFmt.format(progressionSuggestion.weight) : "0"}
      value={weight}
      onChange={(e) => setWeight(e.target.value)}
      onBlur={() => {
        if (weight !== (set.weight?.toString() ?? "")) saveSet(false);
      }}
      className={className}
      disabled={inputsLocked}
    />
  );
  const repsInput = (className: string) => (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={t("workouts.setRepsAria", { n: set.setNumber })}
      placeholder={progressionSuggestion ? String(progressionSuggestion.reps) : "0"}
      value={reps}
      onChange={(e) => setReps(e.target.value)}
      onBlur={() => {
        if (reps !== (set.reps?.toString() ?? "")) saveSet(false);
      }}
      className={className}
      disabled={inputsLocked}
    />
  );
  const deleteButton = (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      onClick={deleteSet}
      className="text-ink3 hover:text-destructive"
      aria-label={t("workouts.deleteSetAria", { n: set.setNumber })}
    >
      <Trash2 className="!size-4" />
    </Button>
  );

  // The set you are standing in front of: large enough to read and hit between two sets.
  if (showToolbar) {
    const step = "flex h-12 flex-1 items-center justify-center gap-1 rounded-2xl bg-[var(--sys-fill)] text-[0.9375rem] font-semibold tabular-nums transition-colors active:bg-tone active:text-tone-ink";
    const target = entry.weight ?? 0;
    const copyable = !!prevSetValues && (prevSetValues.weight != null || prevSetValues.reps != null);
    // Offered only when it says something else than the set above.
    const suggested =
      !!progressionSuggestion &&
      !(
        copyable &&
        prevSetValues?.weight === progressionSuggestion.weight &&
        prevSetValues?.reps === progressionSuggestion.reps
      );
    const shortcut =
      "min-h-12 min-w-0 flex-1 rounded-2xl bg-[var(--sys-fill)] px-3 py-1.5 text-left text-[0.9375rem] leading-tight font-bold transition-colors active:bg-tone active:text-tone-ink";
    const perSide = isBarbell ? perSideSummary(target, isLb ? "LB" : "KG") : null;
    return (
      <div className="page-in rounded-[22px] bg-raised p-3 sm:p-4">
        <div className="flex h-9 items-center justify-between gap-2">
          <h4 className="text-lg font-bold tracking-tight">{title}</h4>
          <span className="-mr-1 flex min-w-0 items-center gap-1">
            {previousHint ? <span className="truncate text-sm text-ink2">{previousHint}</span> : null}
            {deleteButton}
          </span>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2 sm:max-w-md">
          <div>
            <label className="block rounded-[20px] border-2 border-transparent bg-card pt-2 pb-2.5 transition-colors focus-within:border-foreground">
              {weightInput("big-field")}
              <span className="block text-center text-sm font-medium text-ink2">{weightUnitLabel}</span>
            </label>
            <div className="mt-2 flex gap-2">
              <button type="button" className={step} onClick={() => bumpWeight(-weightStep)} aria-label={t("workouts.weightDown")}>
                <Minus className="h-3.5 w-3.5" />
                {stepLabel}
              </button>
              <button type="button" className={step} onClick={() => bumpWeight(weightStep)} aria-label={t("workouts.weightUp")}>
                <Plus className="h-3.5 w-3.5" />
                {stepLabel}
              </button>
            </div>
          </div>
          <div>
            <label className="block rounded-[20px] border-2 border-transparent bg-card pt-2 pb-2.5 transition-colors focus-within:border-foreground">
              {repsInput("big-field")}
              <span className="block text-center text-sm font-medium text-ink2">{t("workouts.reps")}</span>
            </label>
            <div className="mt-2 flex gap-2">
              <button type="button" className={step} onClick={() => bumpReps(-1)} aria-label={t("workouts.repsDown")}>
                <Minus className="h-3.5 w-3.5" />1
              </button>
              <button type="button" className={step} onClick={() => bumpReps(1)} aria-label={t("workouts.repsUp")}>
                <Plus className="h-3.5 w-3.5" />1
              </button>
            </div>
          </div>
        </div>

        {perSide ? (
          <div className="mt-3 flex items-center gap-4">
            <LoadedSide target={target} unit={isLb ? "LB" : "KG"} className="!h-12 w-32 shrink-0" />
            <p className="text-sm text-ink2 tabular-nums">{t("workouts.platesPerSide", { plates: perSide })}</p>
          </div>
        ) : null}

        {copyable || suggested ? (
          <div className="mt-3 flex gap-2 sm:max-w-md">
            {copyable && prevSetValues ? (
              <button type="button" className={shortcut} onClick={copyPrevSet}>
                <span className="block text-[0.8125rem] font-medium text-ink2">
                  {t("workouts.sameAsSet", { n: prevSetValues.setNumber })}
                </span>
                {valuesOf(prevSetValues.weight, prevSetValues.reps)}
              </button>
            ) : null}
            {suggested && progressionSuggestion ? (
              <button type="button" className={shortcut} onClick={applyProgressionSuggestion}>
                <span className="block text-[0.8125rem] font-medium text-ink2">{t("workouts.suggestion")}</span>
                {valuesOf(progressionSuggestion.weight, progressionSuggestion.reps)}
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="mt-3 flex items-center gap-1.5 sm:max-w-md">
          <span className="w-9 shrink-0 text-sm font-semibold text-ink2" title={t("workouts.rpeHint")}>
            {t("workouts.rpe")}
          </span>
          {RPE_VALUES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={rpe === value}
              aria-label={t("workouts.rpeValueAria", { value })}
              onClick={() => setRpe((current) => (current === value ? null : value))}
              className="h-11 flex-1 rounded-2xl bg-[var(--sys-fill)] text-[0.9375rem] font-semibold tabular-nums text-ink2 transition-colors aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {value}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={completeWithEntry}
          disabled={entry.weight == null && entry.reps == null}
          aria-label={`${t("workouts.completeSetAria", { n: set.setNumber })}, ${valuesOf(entry.weight, entry.reps)}`}
          className="mt-3 flex h-15 w-full items-center justify-center gap-2 rounded-full bg-tone text-lg font-bold tracking-tight text-tone-ink transition-[transform,background-color,color] duration-200 active:scale-[0.98] disabled:bg-[var(--sys-fill)] disabled:text-ink3"
        >
          <Check className="h-6 w-6" strokeWidth={2.8} />
          {entry.weight != null && entry.reps != null
            ? `${valuesOf(entry.weight, entry.reps)} ${t("workouts.completeSetShort")}`
            : t("workouts.completeSet")}
        </button>
      </div>
    );
  }

  // Every other set: one line that reads "80 kg × 8".
  const field =
    "h-11 min-w-0 rounded-2xl bg-[var(--sys-fill)] text-center text-base font-semibold tabular-nums outline-none focus:ring-2 focus:ring-foreground";
  return (
    <div className={cn("rounded-[18px]", set.isCompleted && !unlockCompleted && "set-done")}>
      <div className="relative flex min-h-13 items-center gap-3">
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[0.9375rem] font-bold tabular-nums",
            set.isCompleted ? "bg-tone text-tone-ink" : "bg-[var(--sys-fill)] text-ink2",
          )}
          title={title}
        >
          {set.isCompleted ? (
            <Check className="check-draw h-5 w-5" strokeWidth={3} aria-hidden />
          ) : set.isWarmup ? (
            t("workouts.warmupBadge")
          ) : (
            set.setNumber
          )}
        </span>

        {inputsLocked ? (
          <p className="min-w-0 flex-1 text-[1.0625rem] tabular-nums">
            {weight || reps ? (
              <>
                <span className="font-bold">{weight ? numberFmt.format(Number(weight.replace(",", "."))) : "–"}</span>
                <span className="text-ink2"> {weightUnitLabel} × </span>
                <span className="font-bold">{reps || "–"}</span>
              </>
            ) : (
              <span className="text-ink3">{t("workouts.openSet")}</span>
            )}
            {set.isWarmup ? <span className="ml-2 text-sm text-ink3">{title}</span> : null}
          </p>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {weightInput(cn(field, "w-20 flex-1 sm:flex-none"))}
            <span className="text-sm text-ink2">{weightUnitLabel} ×</span>
            {repsInput(cn(field, "w-16 flex-1 sm:flex-none"))}
          </div>
        )}

        {!set.isCompleted && !disabled ? (
          <div className="flex shrink-0 items-center">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => saveSet(true)}
              disabled={!hasAnyValue}
              aria-label={t("workouts.completeSetAria", { n: set.setNumber })}
            >
              <Check />
            </Button>
            {deleteButton}
          </div>
        ) : set.rpe != null ? (
          <span className="shrink-0 pr-1 text-sm text-ink2 tabular-nums">
            {t("workouts.rpe")} {set.rpe}
          </span>
        ) : null}
      </div>
      {previousHint || (progressionSuggestion && !set.isCompleted && !disabled) ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 pr-2 pb-1 pl-12 text-sm">
          {previousHint ? <span className="text-ink2">{previousHint}</span> : null}
          {progressionSuggestion && !set.isCompleted && !disabled ? (
            <button
              type="button"
              onClick={applyProgressionSuggestion}
              className="min-h-9 font-semibold text-tone-text"
            >
              {t("workouts.useSuggestion", { values: valuesOf(progressionSuggestion.weight, progressionSuggestion.reps) })}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}, (prev, next) =>
  prev.set.id === next.set.id &&
  prev.set.isCompleted === next.set.isCompleted &&
  prev.set.weight === next.set.weight &&
  prev.set.reps === next.set.reps &&
  prev.set.setNumber === next.set.setNumber &&
  prev.set.isWarmup === next.set.isWarmup &&
  prev.disabled === next.disabled &&
  prev.previousHint === next.previousHint &&
  prev.progressionSuggestion?.weight === next.progressionSuggestion?.weight &&
  prev.progressionSuggestion?.reps === next.progressionSuggestion?.reps &&
  prev.unlockCompleted === next.unlockCompleted &&
  prev.isNext === next.isNext &&
  prev.isBarbell === next.isBarbell &&
  prev.weightStep === next.weightStep &&
  prev.prevSetValues?.weight === next.prevSetValues?.weight &&
  prev.prevSetValues?.reps === next.prevSetValues?.reps &&
  prev.prevSetValues?.setNumber === next.prevSetValues?.setNumber &&
  // Track online↔offline transition so offlineHandlers are picked up
  !!prev.offlineHandlers === !!next.offlineHandlers
);
