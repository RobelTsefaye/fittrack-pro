import { NextResponse } from "next/server";
import { getExerciseHistory } from "@/features/workouts/exercise-history";
import type { PreviousLogEntry } from "@/features/workouts/previous-logs-types";
import { requireUserId, withApi } from "@/lib/api/route-handler";

/** Last sessions of every exercise the user has logged, to warm the offline cache
 * before a workout is opened. `data` holds only the latest one (Watch catalog). */
export const GET = withApi(async function GET() {
  const userId = await requireUserId();
  const history = await getExerciseHistory(userId);
  const data: Record<string, PreviousLogEntry> = Object.fromEntries(
    Object.entries(history).map(([id, sessions]) => [id, sessions[0]!.sets])
  );
  return NextResponse.json({ data, history });
});
