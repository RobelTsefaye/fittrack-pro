import type { TodayPlan } from "@/features/workouts/today";
import { loadPlanDetailCache, loadPlansCache } from "./screen-caches";
import { startPlanSessionOffline, type OfflinePlanSession } from "./plan-session-offline";
import { distinctQueuedWorkoutIds, loadWorkoutSnapshot } from "./workout-offline-store";

/** Standing in the gym, nobody waits longer than this for a server that does not answer. */
export const START_TIMEOUT_MS = 6_000;
/** A session left open on this device for longer was forgotten, not interrupted. */
const RESUME_WITHIN_MS = 6 * 3600_000;

export type StartOutcome =
  /** The server started (or found) the workout. */
  | { kind: "server"; id: string }
  /** Runs on this device and is uploaded later: open ROUTES.newWorkout. */
  | { kind: "device" }
  /** The server answered and refused (day deleted, invalid request). */
  | { kind: "refused" };

/**
 * POST that starts a workout. `null` means "no usable answer": offline, silence, server or
 * gateway error, or a lost login. None of these may keep anyone from training. If the server
 * did create something after all, the replay removes that untouched duplicate
 * (`removeUnusedStarts`).
 */
export async function postStart(
  url: string,
  body: object,
  timeoutMs = START_TIMEOUT_MS
): Promise<{ id: string } | "refused" | null> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.status === 400 || res.status === 404) return "refused";
    if (!res.ok) return null;
    const id = ((await res.json()) as { data?: { id?: string } }).data?.id;
    return id ? { id } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The day as last seen on this device; without its exercises it still starts, just empty. */
async function cachedSession(sessionId: string): Promise<OfflinePlanSession | null> {
  const plans = (await loadPlansCache<TodayPlan[]>()) ?? [];
  const plan = plans.find((p) => p.sessions?.some((s) => s.id === sessionId));
  if (!plan) return null;
  const detail = await loadPlanDetailCache<{ sessions: OfflinePlanSession[] }>(plan.id);
  return (
    detail?.sessions.find((s) => s.id === sessionId) ?? {
      id: sessionId,
      name: plan.sessions!.find((s) => s.id === sessionId)!.name,
      exercises: [],
    }
  );
}

/** This day is already running on the device and not uploaded yet. */
async function runsOnDevice(sessionId: string): Promise<boolean> {
  for (const id of await distinctQueuedWorkoutIds().catch(() => [])) {
    const snap = await loadWorkoutSnapshot(id);
    if (
      snap?.offlineOrigin &&
      !snap.data.completedAt &&
      snap.data.planSessionId === sessionId &&
      Date.now() - new Date(snap.data.startedAt).getTime() < RESUME_WITHIN_MS
    ) {
      return true;
    }
  }
  return false;
}

/** Starts a plan day on the server or, when that gives no answer, on this device. */
export async function startPlanSession(
  sessionId: string,
  known?: OfflinePlanSession
): Promise<StartOutcome> {
  if (await runsOnDevice(sessionId)) return { kind: "device" };
  const started = await postStart(`/api/plan-sessions/${sessionId}/start`, { resume: true });
  if (started === "refused") return { kind: "refused" };
  if (started) return { kind: "server", id: started.id };
  const session = known ?? (await cachedSession(sessionId));
  if (!session) return { kind: "refused" };
  await startPlanSessionOffline(session);
  return { kind: "device" };
}
