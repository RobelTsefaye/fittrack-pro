"use client";

import Link from "@/components/app-link";
import { usePathname } from "next/navigation";
import { Activity, ChevronRight } from "lucide-react";
import { useI18n } from "@/lib/i18n-provider";
import { useCardioLive } from "@/features/cardio/cardio-live-context";
import { ROUTES } from "@/lib/constants";
import { splitTone, toneVars } from "@/lib/split-hue";

/** Mirrors ActiveWorkoutBanner's look for the parallel cardio flow — cardio
 *  has no DB workout row to poll (see cardio-connectivity.ts), so this reads
 *  the live WatchConnectivity push instead of an API. */
export function CardioActiveBanner() {
  const { t } = useI18n();
  const pathname = usePathname();
  const live = useCardioLive();

  if (!live?.isRunning) return null;
  if (pathname === ROUTES.cardioWorkout) return null;

  return (
    <Link
      href={ROUTES.cardioWorkout}
      className="now-bar"
      style={toneVars(splitTone("cardio"))}
      aria-label={t("cardio.activeSessionBannerAria")}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0b0c0f] text-white">
        <Activity className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 truncate text-base font-bold tracking-tight">
        {t("cardio.activeSessionBanner")}
      </span>
      <ChevronRight className="h-5 w-5 shrink-0" aria-hidden />
    </Link>
  );
}
