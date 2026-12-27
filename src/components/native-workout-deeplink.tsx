"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { useRouter } from "next/navigation";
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

      const res = await fetch(`/api/plan-sessions/${sessionId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume: true }),
        credentials: "include",
      });
      if (!res.ok) return;
      const json = (await res.json()) as { data: { id: string } };
      router.push(workoutHref(json.data.id));
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [router]);

  return null;
}
