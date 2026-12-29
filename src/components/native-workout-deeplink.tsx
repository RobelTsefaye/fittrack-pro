"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { useRouter } from "next/navigation";
import { ROUTES } from "@/lib/constants";
import { startPlanSession } from "@/lib/offline/start-plan-session";
import { workoutHref } from "@/lib/workout-href";

export function NativeWorkoutDeepLink() {
  const router = useRouter();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = CapacitorApp.addListener("appUrlOpen", async (data) => {
      const url = new URL(data.url);
      if (url.protocol !== "fittrackpro:" || url.hostname !== "start-workout") return;
      const sessionId = url.searchParams.get("sessionId");
      if (!sessionId) return;

      const started = await startPlanSession(sessionId).catch(() => null);
      if (started?.kind === "server") router.push(workoutHref(started.id));
      else router.push(started?.kind === "device" ? ROUTES.newWorkout : ROUTES.workouts);
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [router]);

  return null;
}
