import { HISTORY_SESSIONS, type ExerciseHistory } from "@/features/workouts/previous-logs-types";
import { tryGetOfflineDb } from "./db";

/**
 * Read-cache helpers for the screens that just need "show last-known JSON
 * offline" — no queue, no conflict handling (see
 * project-docs/offline-first-roadmap.md Phase 3). Workouts, body weight, and
 * the exercise catalog each have their own store file since they also carry
 * write-queue logic; these five are pure read caches, so one small file
 * covers all of them instead of five near-identical ones.
 */

export async function saveDashboardCache<T>(payload: T): Promise<void> {
  const db = tryGetOfflineDb();
  if (!db) return;
  await db.dashboardCache.put({ id: "default", payload: JSON.stringify(payload), updatedAt: Date.now() });
}

export async function loadDashboardCache<T>(): Promise<T | null> {
  const db = tryGetOfflineDb();
  if (!db) return null;
  const row = await db.dashboardCache.get("default");
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

export async function saveAchievementsCache<T>(payload: T): Promise<void> {
  const db = tryGetOfflineDb();
  if (!db) return;
  await db.achievementsCache.put({ id: "default", payload: JSON.stringify(payload), updatedAt: Date.now() });
}

export async function loadAchievementsCache<T>(): Promise<T | null> {
  const db = tryGetOfflineDb();
  if (!db) return null;
  const row = await db.achievementsCache.get("default");
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

export async function saveMuscleHeatmapCache<T>(payload: T): Promise<void> {
  const db = tryGetOfflineDb();
  if (!db) return;
  await db.muscleHeatmapCache.put({ id: "default", payload: JSON.stringify(payload), updatedAt: Date.now() });
}

export async function loadMuscleHeatmapCache<T>(): Promise<T | null> {
  const db = tryGetOfflineDb();
  if (!db) return null;
  const row = await db.muscleHeatmapCache.get("default");
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

export async function savePlansCache<T>(payload: T): Promise<void> {
  const db = tryGetOfflineDb();
  if (!db) return;
  await db.plansCache.put({ id: "default", payload: JSON.stringify(payload), updatedAt: Date.now() });
}

export async function loadPlansCache<T>(): Promise<T | null> {
  const db = tryGetOfflineDb();
  if (!db) return null;
  const row = await db.plansCache.get("default");
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

/** `screen` keys the row — one per health sub-screen (dashboard/sleep/recovery/nutrition/cardio). */
export async function saveHealthCache<T>(screen: string, payload: T): Promise<void> {
  const db = tryGetOfflineDb();
  if (!db) return;
  await db.healthCache.put({ id: screen, payload: JSON.stringify(payload), updatedAt: Date.now() });
}

export async function loadHealthCache<T>(screen: string): Promise<T | null> {
  const db = tryGetOfflineDb();
  if (!db) return null;
  const row = await db.healthCache.get(screen);
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

/** `planId` keys the row — full plan detail (sessions + exercises + targetSets), not just the summary `plansCache` holds. */
export async function savePlanDetailCache<T>(planId: string, payload: T): Promise<void> {
  const db = tryGetOfflineDb();
  if (!db) return;
  await db.planDetailCache.put({ id: planId, payload: JSON.stringify(payload), updatedAt: Date.now() });
}

export async function loadPlanDetailCache<T>(planId: string): Promise<T | null> {
  const db = tryGetOfflineDb();
  if (!db) return null;
  const row = await db.planDetailCache.get(planId);
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

/** `exerciseId` keys the row — the history/analytics payload for one exercise
 *  (project-docs/instant-load-roadmap.md Phase B). Shared by
 *  exercise-detail-view.tsx and most-used-exercises-view.tsx's detail pane. */
export async function saveExerciseDetailCache<T>(exerciseId: string, payload: T): Promise<void> {
  const db = tryGetOfflineDb();
  if (!db) return;
  await db.exerciseDetailCache.put({ id: exerciseId, payload: JSON.stringify(payload), updatedAt: Date.now() });
}

export async function loadExerciseDetailCache<T>(exerciseId: string): Promise<T | null> {
  const db = tryGetOfflineDb();
  if (!db) return null;
  const row = await db.exerciseDetailCache.get(exerciseId);
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

export async function saveMostUsedExercisesCache<T>(payload: T): Promise<void> {
  const db = tryGetOfflineDb();
  if (!db) return;
  await db.mostUsedExercisesCache.put({ id: "default", payload: JSON.stringify(payload), updatedAt: Date.now() });
}

export async function loadMostUsedExercisesCache<T>(): Promise<T | null> {
  const db = tryGetOfflineDb();
  if (!db) return null;
  const row = await db.mostUsedExercisesCache.get("default");
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

export async function saveBodyMeasurementsCache<T>(payload: T): Promise<void> {
  const db = tryGetOfflineDb();
  if (!db) return;
  await db.bodyMeasurementsCache.put({ id: "default", payload: JSON.stringify(payload), updatedAt: Date.now() });
}

export async function loadBodyMeasurementsCache<T>(): Promise<T | null> {
  const db = tryGetOfflineDb();
  if (!db) return null;
  const row = await db.bodyMeasurementsCache.get("default");
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

export async function saveRecordsCache<T>(payload: T): Promise<void> {
  const db = tryGetOfflineDb();
  if (!db) return;
  await db.recordsCache.put({ id: "default", payload: JSON.stringify(payload), updatedAt: Date.now() });
}

export async function loadRecordsCache<T>(): Promise<T | null> {
  const db = tryGetOfflineDb();
  if (!db) return null;
  const row = await db.recordsCache.get("default");
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

/** Stores the last sessions per exercise. Merges, never replaces the table: one fetch
 *  only covers the exercises of one workout. (Lives in `progressionCache`; the older
 *  `previousLogsCache` table only knew the latest session and is no longer used.) */
export async function saveExerciseHistoryCache(history: ExerciseHistory): Promise<void> {
  const db = tryGetOfflineDb();
  if (!db) return;
  const now = Date.now();
  await db.progressionCache.bulkPut(
    Object.entries(history).map(([id, sessions]) => ({
      id,
      payload: JSON.stringify(sessions),
      updatedAt: now,
    }))
  );
}

/** Exercises that aren't cached are absent from the result, not an error. */
export async function loadExerciseHistoryCache(exerciseIds: string[]): Promise<ExerciseHistory> {
  const db = tryGetOfflineDb();
  if (!db || exerciseIds.length === 0) return {};
  const rows = await db.progressionCache.bulkGet(exerciseIds);
  const result: ExerciseHistory = {};
  for (const row of rows) {
    if (!row) continue;
    try {
      const sessions: unknown = JSON.parse(row.payload);
      if (Array.isArray(sessions)) result[row.id] = sessions as ExerciseHistory[string];
    } catch {
      // skip corrupt entry
    }
  }
  return result;
}

/** Puts a just finished workout in front, so the next one (maybe offline) builds on it. */
export async function addToExerciseHistoryCache(finished: ExerciseHistory): Promise<void> {
  const cached = await loadExerciseHistoryCache(Object.keys(finished));
  await saveExerciseHistoryCache(
    Object.fromEntries(
      Object.entries(finished).map(([id, sessions]) => {
        const dates = new Set(sessions.map((s) => s.date));
        const older = (cached[id] ?? []).filter((s) => !dates.has(s.date));
        return [id, [...sessions, ...older].slice(0, HISTORY_SESSIONS)];
      })
    )
  );
}
