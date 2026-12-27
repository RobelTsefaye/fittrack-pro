"use client";

import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { workoutHref } from "@/lib/workout-href";
import { useI18n } from "@/lib/i18n-provider";
import { tryGetOfflineDb } from "@/lib/offline/db";
import { listOfflineOriginWorkouts } from "@/lib/offline/workout-offline-store";
import { Capacitor } from "@capacitor/core";
import { WatchConnectivity } from "@/lib/native/watch-connectivity";
import type { WorkoutListItemDTO } from "@/features/workouts/workouts-list-data";
import { splitTone, toneVars } from "@/lib/split-hue";
import { Plate } from "@/components/plate/plate";
import { TodayHero } from "@/features/workouts/components/today-hero";
import { WeekStrip } from "@/features/workouts/components/week-strip";

type WorkoutListItem = WorkoutListItemDTO;
type NativeTerminalWorkout = {
  id: string;
  serverWorkoutId?: string;
  name: string;
  startedAt: string;
  endedAt?: string | null;
  queue?: Array<{ kind?: string }>;
  workoutExercises: Array<{
    exercise: { id: string; name: string };
    sets: Array<{ id: string }>;
  }>;
};

function formatDay(iso: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
}
function formatTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(new Date(iso));
}
function formatDuration(seconds: number | null | undefined) {
  if (seconds == null) return null;
  const m = Math.floor(seconds / 60);
  if (m >= 60) { const h = Math.floor(m / 60); return `${h}h ${m % 60}m`; }
  return `${m}m`;
}
function sortWorkouts(data: WorkoutListItem[]) {
  return [...data].sort((a, b) => {
    const aA = !a.completedAt, bA = !b.completedAt;
    if (aA && !bA) return -1;
    if (!aA && bA) return 1;
    return new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime();
  });
}

function getTimePeriod(iso: string): "today" | "thisWeek" | "lastWeek" | "earlier" {
  const date = new Date(iso);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayOfWeek = (now.getDay() + 6) % 7; // 0=Mon
  const thisWeekStart = new Date(todayStart);
  thisWeekStart.setDate(todayStart.getDate() - dayOfWeek);
  const lastWeekStart = new Date(thisWeekStart);
  lastWeekStart.setDate(thisWeekStart.getDate() - 7);

  if (date >= todayStart) return "today";
  if (date >= thisWeekStart) return "thisWeek";
  if (date >= lastWeekStart) return "lastWeek";
  return "earlier";
}

function groupWorkouts(workouts: WorkoutListItem[]) {
  const order: ("today" | "thisWeek" | "lastWeek" | "earlier")[] = [
    "today",
    "thisWeek",
    "lastWeek",
    "earlier",
  ];
  const map = new Map<string, WorkoutListItem[]>();
  for (const label of order) map.set(label, []);

  for (const w of workouts) {
    const ref = w.completedAt ?? w.startedAt;
    const label = !w.completedAt ? "today" : getTimePeriod(ref);
    map.get(label)!.push(w);
  }

  return order
    .map((label) => ({ label, items: map.get(label)! }))
    .filter((g) => g.items.length > 0);
}

async function saveWorkoutListCache(data: WorkoutListItem[]) {
  const db = tryGetOfflineDb(); if (!db) return;
  await db.workoutListCache.put({ id: "default", payload: JSON.stringify(data), updatedAt: Date.now() });
}
async function loadWorkoutListCache(): Promise<WorkoutListItem[] | null> {
  const db = tryGetOfflineDb(); if (!db) return null;
  const row = await db.workoutListCache.get("default"); if (!row) return null;
  try { return JSON.parse(row.payload) as WorkoutListItem[]; } catch { return null; }
}

/** The server-backed list (cache or fresh fetch) only knows about workouts
 *  the server has already seen — a workout started and even finished fully
 *  offline is invisible there until the write queue syncs. Merges in
 *  anything still local under its own client id so it doesn't just vanish
 *  from the list in the meantime. */
async function mergeOfflineWorkouts(list: WorkoutListItem[]): Promise<WorkoutListItem[]> {
  const local = await listOfflineOriginWorkouts();
  const known = new Set(list.map((w) => w.id));
  const extra: WorkoutListItem[] = local
    .filter((w) => !known.has(w.id))
    .map((w) => ({
      id: w.id,
      name: w.name,
      startedAt: w.startedAt,
      completedAt: w.completedAt,
      durationSeconds: w.durationSeconds,
      planSessionId: w.planSessionId,
      workoutExercises: w.workoutExercises.map((we) => ({
        exercise: { id: we.exercise.id, name: we.exercise.name },
        sets: we.sets
          .filter((s) => !s.isWarmup && (w.completedAt == null || s.isCompleted || (s.reps ?? 0) > 0))
          .map((s) => ({ id: s.id })),
      })),
    }));
  // Native Watch queues live in the App Group rather than IndexedDB. A
  // completed offline Watch workout should therefore stay visible in history
  // while its terminal upload is waiting/retrying, instead of disappearing
  // until the server happens to receive it.
  if (Capacitor.isNativePlatform()) {
    try {
      const { terminalJSON } = await WatchConnectivity.getTerminalOfflineWorkouts();
      const terminal = terminalJSON ? JSON.parse(terminalJSON) as NativeTerminalWorkout[] : [];
      for (const workout of terminal) {
        // Queued terminal jobs retain `completeWorkout`; jobs that already
        // replayed have an empty queue but an `endedAt` receipt. Both must be
        // rendered, otherwise a fast background replay races the history UI.
        const waitingForCompletion = workout.queue?.some(({ kind }) => kind === "completeWorkout") ?? false;
        if (!workout.endedAt && !waitingForCompletion) continue;
        // A native queue receiving an id only means its POST reached the
        // server; it does not mean the web API can read that workout yet.
        // Keep the row non-navigable until this very list response confirms
        // the server record, otherwise tapping it races straight into 404.
        const serverIndex = workout.serverWorkoutId
          ? list.findIndex((entry) => entry.id === workout.serverWorkoutId)
          : -1;
        const serverConfirmed = serverIndex >= 0;
        const id = serverConfirmed
          ? workout.serverWorkoutId!
          : `watch-offline:${workout.id}`;
        const endedAt = workout.endedAt ?? workout.startedAt;
        const durationSeconds = Math.max(0, Math.round(
          (new Date(endedAt).getTime() - new Date(workout.startedAt).getTime()) / 1000
        ));
        const item: WorkoutListItem = {
          id,
          name: workout.name,
          startedAt: workout.startedAt,
          completedAt: endedAt,
          durationSeconds,
          workoutExercises: workout.workoutExercises.map((we) => ({
            exercise: { id: we.exercise.id, name: we.exercise.name },
            sets: we.sets.map((set) => ({ id: set.id })),
          })),
        };
        // Once the server has returned its completed record, it is the source
        // of truth. Only a still-pending terminal job may replace an active
        // server row; the short-lived native receipt merely fills a cache/API
        // gap and must not permanently shadow later server edits.
        if (serverConfirmed) {
          if (waitingForCompletion) list[serverIndex] = item;
        }
        else if (!known.has(id)) extra.push(item);
      }
    } catch {
      // The regular server/IndexedDB list remains usable if native state is unavailable.
    }
  }
  return [...list, ...extra];
}

export function WorkoutHistoryList({ initialWorkouts = [] }: { initialWorkouts?: WorkoutListItemDTO[] }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [workouts, setWorkouts] = useState<WorkoutListItem[]>(() => sortWorkouts(initialWorkouts));
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function deleteCompletedWorkout(id: string) {
    if (!confirm(t("workouts.deleteCompletedConfirm"))) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      window.alert(t("workouts.deleteCompletedOffline")); return;
    }
    setDeletingId(id);
    try {
      const res = await fetch(`/api/workouts/${id}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        window.alert(j.error ?? t("workouts.deleteCompletedFailed")); return;
      }
      setWorkouts((prev) => prev.filter((w) => w.id !== id));
      router.refresh();
    } finally { setDeletingId(null); }
  }

  const fetchWorkouts = useCallback(async () => {
    // Cache-first, always — paints the last-known list instantly instead of
    // blocking on the network, then a fresh fetch below quietly replaces it.
    // Either way, merge in anything still local-only (started/finished
    // offline, not yet synced) so it doesn't disappear from the list.
    const cached = await loadWorkoutListCache();
    if (cached) {
      setWorkouts(sortWorkouts(await mergeOfflineWorkouts(cached)));
      setLoading(false);
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      if (!cached) setWorkouts(sortWorkouts(await mergeOfflineWorkouts([])));
      setLoading(false);
      return;
    }
    try {
      const res = await fetch("/api/workouts?limit=50");
      const json = await res.json();
      const data: WorkoutListItem[] = json.data ?? [];
      const sorted = sortWorkouts(await mergeOfflineWorkouts(data));
      setWorkouts(sorted);
      await saveWorkoutListCache(data);
    } catch {
      // already showing cache (if any) — nothing more to do
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchWorkouts();
  }, [fetchWorkouts]);

  useEffect(() => {
    const onSynced = () => void fetchWorkouts();
    // Fires the instant a workout starts/finishes (workout-detail.tsx), not
    // just after a full offline-queue sync — so a list left mounted in the
    // background (rare with the App Router, but happens on fast back/forward
    // nav) refreshes immediately instead of only on its own next mount.
    window.addEventListener("fittrack-active-workout-changed", onSynced);
    window.addEventListener("fittrack-offline-synced", onSynced);
    return () => {
      window.removeEventListener("fittrack-active-workout-changed", onSynced);
      window.removeEventListener("fittrack-offline-synced", onSynced);
    };
  }, [fetchWorkouts]);

  const groups = groupWorkouts(workouts);

  return (
    <div className="space-y-6 lg:space-y-14">
      {loading && workouts.length === 0 ? (
        <div className="space-y-8" aria-hidden>
          <div className="today skeleton !rounded-[32px]" />
          <div className="skeleton h-24" />
        </div>
      ) : (
        <>
          <TodayHero workouts={workouts} />
          {workouts.length > 0 ? (
            <WeekStrip workouts={workouts} />
          ) : (
            <div className="max-w-md space-y-2">
              <h2 className="section-title">{t("workouts.noWorkouts")}</h2>
              <p className="text-ink2">{t("workouts.noWorkoutsHint")}</p>
            </div>
          )}
        </>
      )}

      {groups.map((group) => (
        <section key={group.label} className="space-y-3">
          <h2 className="section-title">{t(`workouts.period.${group.label}`)}</h2>
          <div className="stagger-children grid grid-cols-[minmax(0,1fr)] gap-x-12 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
            {group.items.map((w) => {
              const isActive = !w.completedAt;
              const isAwaitingSync = w.id.startsWith("watch-offline:");
              const setCount = w.workoutExercises.reduce((n, we) => n + we.sets.length, 0);
              const dur = formatDuration(w.durationSeconds);
              const tone = splitTone(w.name);
              const names = w.workoutExercises.map((we) => we.exercise.name);

              return (
                // A div with button semantics, not <button>: the row contains
                // its own delete <Button>, and nested buttons are invalid HTML
                // (React hydration error).
                <div
                  key={w.id}
                  role="button"
                  tabIndex={isAwaitingSync ? -1 : 0}
                  className="row tone group cursor-pointer"
                  style={toneVars(tone)}
                  aria-disabled={isAwaitingSync || undefined}
                  aria-describedby={isAwaitingSync ? `workout-sync-hint-${w.id}` : undefined}
                  onClick={() => {
                    if (!isAwaitingSync) router.push(workoutHref(w.id));
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if ((e.key === "Enter" || e.key === " ") && !isAwaitingSync) {
                      e.preventDefault();
                      router.push(workoutHref(w.id));
                    }
                  }}
                >
                  {isAwaitingSync ? (
                    <span id={`workout-sync-hint-${w.id}`} className="sr-only">
                      {t("workouts.syncPendingHint")}
                    </span>
                  ) : null}
                  <Plate
                    tone={tone}
                    label={new Date(w.startedAt).getDate()}
                    className="row-plate h-14 w-14"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2">
                      <span className="row-name truncate">{w.name?.trim() || t("workouts.workoutFallback")}</span>
                      {isActive && (
                        <span className="shrink-0 rounded-full bg-tone px-2 py-0.5 text-xs font-bold text-tone-ink">
                          {t("workouts.live")}
                        </span>
                      )}
                      {isAwaitingSync && (
                        <span className="shrink-0 rounded-full bg-[#ffc21a] px-2 py-0.5 text-xs font-bold text-[#0b0c0f]">
                          {t("workouts.syncBadge")}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-ink2">
                      {names.length > 0
                        ? names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : "")
                        : formatDay(w.startedAt, locale)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right text-sm tabular-nums">
                    <p className="font-semibold">{isActive ? formatTime(w.startedAt) : dur}</p>
                    <p className="mt-0.5 text-ink2">
                      {setCount === 1 ? t("workouts.setOne") : t("workouts.setMany", { count: setCount })}
                    </p>
                  </div>
                  {!isActive && !isAwaitingSync && (
                    // Pointer devices only; on the phone a workout is deleted from its own page.
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="absolute top-1/2 right-3 hidden -translate-y-1/2 bg-card opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:hover)]:inline-flex"
                      disabled={deletingId === w.id}
                      aria-label={t("workouts.deleteCompletedAria")}
                      onClick={(e) => {
                        e.preventDefault(); e.stopPropagation();
                        void deleteCompletedWorkout(w.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
