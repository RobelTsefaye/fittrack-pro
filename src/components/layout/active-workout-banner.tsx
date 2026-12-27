"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/app-link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Plate } from "@/components/plate/plate";
import { useWorkoutTimer } from "@/features/workouts/hooks/use-workout-timer";
import { splitTone, toneVars } from "@/lib/split-hue";
import { useI18n } from "@/lib/i18n-provider";
import { workoutHref } from "@/lib/workout-href";
import { Capacitor } from "@capacitor/core";
import { WatchConnectivity } from "@/lib/native/watch-connectivity";
import { getCachedToken } from "@/lib/native/auth-token-cache";

const CHANGED = "fittrack-active-workout-changed";

type ActiveItem = { id: string; name: string | null; startedAt: string };
type NativeWatchOfflineItem = { id: string; name: string; startedAt: string; queue?: Array<{ kind?: string }> };
export type ActiveWorkoutItem = ActiveItem;

export function ActiveWorkoutBanner({ initialActive = null }: { initialActive?: ActiveItem | null }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const { status } = useSession();
  // Native authentication is bearer-token based. The cookie session backing
  // useSession() is only best-effort in WKWebView and can expire while that
  // token remains valid, so it must not hide a real active workout.
  const [nativeToken, setNativeToken] = useState<boolean | null>(
    Capacitor.isNativePlatform() ? null : true
  );
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    void getCachedToken().then((token) => setNativeToken(token != null));
  }, []);
  const isNative = Capacitor.isNativePlatform();
  const [active, setActive] = useState<ActiveItem | null>(initialActive);
  const [nativeWatchOffline, setNativeWatchOffline] = useState<NativeWatchOfflineItem | null>(null);
  // When the server already gave us a snapshot for the very first paint —
  // skip the redundant client refetch on mount so the banner can't pop
  // in/out mid-tap right after navigation (that shift used to make taps on
  // the list below register on the wrong row, e.g. on the "Mehr" page).
  // Seeded in the mount effect below rather than inline (`useRef(Date.now())`)
  // — calling Date.now() during render is impure and flagged by the React
  // Compiler; the effect runs before the stale-guard effect, so the initial
  // refetch is still skipped.
  const lastFetchedAt = useRef(0);
  useEffect(() => {
    if (initialActive) lastFetchedAt.current = Date.now();
  }, [initialActive]);

  const fetchActive = useCallback(async () => {
    // No synchronous setState here — this is invoked straight from effect
    // bodies, and a sync setActive would trip React 19's set-state-in-effect
    // rule. The signed-out case is handled by the render guard below instead.
    if (isNative ? nativeToken !== true : status !== "authenticated") return;
    lastFetchedAt.current = Date.now();
    try {
      const res = await fetch("/api/workouts?status=active&limit=1", { credentials: "include" });
      if (!res.ok) { setActive(null); return; }
      const json = (await res.json()) as { data?: ActiveItem[] };
      const item = json.data?.[0] ?? null;
      setActive(item);

      // ── Pre-cache the active workout page so it works offline ──────────
      if (item && navigator.onLine && "serviceWorker" in navigator) {
        const workoutUrl = `/workouts/${item.id}`;
        // Store ID in localStorage so other warmers can pick it up
        try { localStorage.setItem("fittrack-active-workout-url", workoutUrl); } catch { /**/ }
        navigator.serviceWorker.ready
          .then((reg) => reg.active?.postMessage({ type: "WARM_CACHE", routes: [workoutUrl] }))
          .catch(() => { /**/ });
      } else if (!item) {
        try { localStorage.removeItem("fittrack-active-workout-url"); } catch { /**/ }
      }
    } catch {
      setActive(null);
    }
  }, [status, isNative, nativeToken]);

  // Route changes only refetch when the data is stale — without the guard
  // every tab switch fires an extra API call before the page can settle.
  // Deferred to a (cancellable) timeout so the fetch kicks off outside the
  // effect body itself — setState must only ever run from a callback here.
  useEffect(() => {
    if (Date.now() - lastFetchedAt.current < 10_000) return;
    const id = setTimeout(() => { void fetchActive(); }, 0);
    return () => clearTimeout(id);
  }, [fetchActive, pathname]);

  useEffect(() => {
    const onChanged = () => void fetchActive();
    window.addEventListener(CHANGED, onChanged);
    window.addEventListener("fittrack-offline-synced", onChanged);
    // 25s felt like the app was "constantly loading" in the background —
    // the event listeners above already cover the cases where accuracy
    // actually matters (workout start/stop, offline sync, tab refocus), so
    // this interval is just a slow safety-net poll, not the primary trigger.
    const iv = setInterval(() => void fetchActive(), 90000);
    const onVis = () => { if (document.visibilityState === "visible") void fetchActive(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener(CHANGED, onChanged);
      window.removeEventListener("fittrack-offline-synced", onChanged);
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [fetchActive]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    async function loadNativeWatchOffline() {
      try {
        const { pendingJSON } = await WatchConnectivity.getPendingOfflineWorkout();
        const pending = pendingJSON ? JSON.parse(pendingJSON) as NativeWatchOfflineItem : null;
        const ended = pending?.queue?.some(({ kind }) => kind === "completeWorkout" || kind === "deleteWorkout");
        if (!cancelled) setNativeWatchOffline(ended ? null : pending);
      } catch {
        if (!cancelled) setNativeWatchOffline(null);
      }
    }
    void loadNativeWatchOffline();
    const interval = window.setInterval(() => void loadNativeWatchOffline(), 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  // Signed out (or session expired): hide the banner outright rather than
  // clearing `active` state from within fetchActive. Deliberately checks for
  // "unauthenticated" (not !== "authenticated") so the server-provided banner
  // stays visible during the brief client-side "loading" phase — hiding it
  // there would reintroduce the pop-in/layout-shift this component guards
  // against (see lastFetchedAt comment above).
  if (nativeWatchOffline) {
    return (
      <NowBar
        href={workoutHref(nativeWatchOffline.id)}
        name={nativeWatchOffline.name}
        startedAt={nativeWatchOffline.startedAt}
        note={t("workouts.watchOfflineActive")}
        ariaLabel={t("workouts.watchOfflineOpenAria", { name: nativeWatchOffline.name })}
      />
    );
  }
  const signedOut = isNative ? nativeToken === false : status === "unauthenticated";
  if (signedOut || !active) return null;
  // On native, the current workout's URL is /workouts/_?id=<id> (see
  // workout-href.ts); on web it's the plain /workouts/<id> path. Read the
  // query directly off window.location rather than useSearchParams() — that
  // hook needs a Suspense boundary, and this component sits at the app-shell
  // root where every page would have to be wrapped for it.
  const onActiveWorkoutPage =
    pathname === `/workouts/${active.id}` ||
    (pathname === "/workouts/_" &&
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("id") === active.id);
  if (onActiveWorkoutPage) return null;

  const title = active.name?.trim() || t("workouts.workoutFallback");

  return (
    <NowBar
      href={workoutHref(active.id)}
      name={title}
      startedAt={active.startedAt}
      note={t("workouts.activeSessionBanner")}
      ariaLabel={t("workouts.activeSessionBannerAria", { name: title })}
    />
  );
}

/** The running session as a plate that keeps turning, one tap away from every page. */
function NowBar({
  href,
  name,
  startedAt,
  note,
  ariaLabel,
}: {
  href: string;
  name: string;
  startedAt: string;
  note: string;
  ariaLabel: string;
}) {
  const start = useMemo(() => new Date(startedAt), [startedAt]);
  const { formatted } = useWorkoutTimer(start);
  const tone = splitTone(name);
  return (
    <Link href={href} className="now-bar" style={toneVars(tone)} aria-label={ariaLabel}>
      <Plate tone={{ hue: tone.ink, ink: tone.hue }} className="spin h-11 w-11" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-bold leading-tight tracking-tight">{name}</span>
        <span className="block truncate text-[0.8125rem] font-medium leading-tight">{note}</span>
      </span>
      <span className="font-display text-xl font-bold">{formatted}</span>
    </Link>
  );
}

export function notifyActiveWorkoutChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CHANGED));
  }
}
