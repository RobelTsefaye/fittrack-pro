"use client";

import { useEffect } from "react";
import type { ExerciseHistory } from "@/features/workouts/previous-logs-types";
import { saveExerciseHistoryCache } from "@/lib/offline/screen-caches";

/** Opportunistically seeds all prior exercise logs while online, rather than
 * waiting until each exercise happens to appear in an active workout. */
export function PreviousLogsCacheWarmer() {
  useEffect(() => {
    let cancelled = false;
    async function warm() {
      if (typeof navigator === "undefined" || !navigator.onLine) return;
      try {
        const response = await fetch("/api/workouts/previous-logs-all", { credentials: "include" });
        if (!response.ok) return;
        const json = (await response.json()) as { history?: ExerciseHistory };
        if (!cancelled && json.history) await saveExerciseHistoryCache(json.history);
      } catch {
        // Offline cache warming is strictly best-effort.
      }
    }

    void warm();
    window.addEventListener("online", warm);
    return () => {
      cancelled = true;
      window.removeEventListener("online", warm);
    };
  }, []);

  return null;
}
