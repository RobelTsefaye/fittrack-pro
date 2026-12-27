"use client";

import { usePathname } from "next/navigation";
import { ActiveWorkoutBanner, type ActiveWorkoutItem } from "@/components/layout/active-workout-banner";
import { CardioActiveBanner } from "@/components/layout/cardio-active-banner";
import { RestTimerProvider } from "@/features/workouts/rest-timer-context";
import { CardioLiveProvider } from "@/features/cardio/cardio-live-context";
import { MobileTopBar } from "@/components/layout/navbar";
import { BottomTabBar } from "@/components/layout/bottom-tab-bar";
import { Sidebar } from "@/components/layout/sidebar";

export function AppShell({
  children,
  initialActiveWorkout = null,
}: {
  children: React.ReactNode;
  initialActiveWorkout?: ActiveWorkoutItem | null;
}) {
  // Keyed by the path, so every page change rises in once.
  const pathname = usePathname();
  return (
    <div className="app-root relative flex h-dvh max-h-dvh min-h-dvh overflow-hidden bg-background">
      {/* Desktop sidebar (≥ lg); phones and tablets use the bottom tab bar. */}
      <div className="hidden lg:flex">
        <Sidebar />
      </div>

      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <CardioLiveProvider>
          <RestTimerProvider>
            {/* Lies over the content and only shows once a page's own title has scrolled away. */}
            <MobileTopBar />
            <main
              id="main-content"
              className="main-scroll page-top tab-bar-safe flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain px-4 sm:px-6 md:px-8 lg:pr-5 lg:pl-1"
            >
              <div key={pathname} className="page-in mx-auto w-full max-w-[1180px]">
                {children}
              </div>
            </main>
            <div aria-hidden className="dock-ground lg:hidden" />
            {/* A running session docks above the tab bar. */}
            <ActiveWorkoutBanner initialActive={initialActiveWorkout} />
            <CardioActiveBanner />
            <BottomTabBar />
          </RestTimerProvider>
        </CardioLiveProvider>
      </div>
    </div>
  );
}
