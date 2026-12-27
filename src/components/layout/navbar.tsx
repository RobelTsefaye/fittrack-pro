"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { WifiOff } from "lucide-react";
import { useI18n } from "@/lib/i18n-provider";
import { cn } from "@/lib/utils";
import { ROUTES } from "@/lib/constants";

/* ── Page-title lookup for the mobile top bar ───────────────────── */
function usePageTitle() {
  const pathname = usePathname();
  const { t } = useI18n();

  // Only the four tabs: a page below them has its own back button and name.
  if (pathname === ROUTES.workouts)  return t("nav.workouts");
  if (pathname === ROUTES.plans)     return t("nav.plans");
  if (pathname === ROUTES.exercises) return t("nav.exercises");
  if (pathname === ROUTES.settings)  return t("nav.settings");
  return "";
}

/** Subscribe to the browser's online/offline status without a setState-in-
 *  effect (which React 19 flags as a cascading-render smell). Server render
 *  assumes online so the offline indicator never appears in SSR markup. */
function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

/**
 * iOS large-title behaviour: pages render their own big heading, so the
 * compact bar title only fades in once the page has scrolled past it.
 */
function useScrolledPast(threshold: number) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const main = document.getElementById("main-content");
    if (!main) return;
    const update = () => setScrolled(main.scrollTop > threshold);
    update();
    main.addEventListener("scroll", update, { passive: true });
    return () => main.removeEventListener("scroll", update);
  }, [pathname, threshold]);
  return scrolled;
}

/**
 * Visible only on mobile (< lg). Lies over the content without taking up space, so
 * neither the title fading in nor the offline chip ever moves what is below: a
 * shifting row between finger-down and finger-up used to hit the wrong target.
 */
export function MobileTopBar() {
  const { t } = useI18n();
  const title = usePageTitle();
  const showTitle = useScrolledPast(84) && !!title;
  const scrolled = useScrolledPast(6);
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  );

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 lg:hidden">
      {/* Behind the clock and the Dynamic Island nothing may scroll through. */}
      <div className={cn("safe-top-pad bg-background", !scrolled && "opacity-0")} />
      <div
        className={cn(
          "bg-background transition-opacity duration-200",
          showTitle ? "opacity-100" : "opacity-0"
        )}
        aria-hidden={!showTitle}
      >
        <p className="flex h-11 items-center justify-center text-[0.9375rem] font-semibold tracking-tight">
          {title}
        </p>
      </div>
      {!isOnline && (
        <span
          className="absolute right-4 inline-flex h-7 items-center gap-1.5 rounded-full bg-[#ffc21a] px-2.5 text-xs font-semibold text-[#0b0c0f]"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 8px)" }}
          role="status"
          aria-label={t("offline.banner")}
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          Offline
        </span>
      )}
    </header>
  );
}
