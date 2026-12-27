"use client";

import Link from "@/components/app-link";
import { usePathname } from "next/navigation";
import { Disc3, CalendarRange, Dumbbell, SlidersHorizontal } from "lucide-react";
import { ROUTES } from "@/lib/constants";
import { useI18n } from "@/lib/i18n-provider";

// Training only: workouts, plans, the exercise library and settings.
export const NAV_ITEMS = [
  { href: ROUTES.workouts, icon: Disc3, labelKey: "nav.workouts" },
  { href: ROUTES.plans, icon: CalendarRange, labelKey: "nav.plans" },
  { href: ROUTES.exercises, icon: Dumbbell, labelKey: "nav.exercises" },
  { href: ROUTES.settings, icon: SlidersHorizontal, labelKey: "nav.settingsShort" },
] as const;

export function BottomTabBar() {
  const pathname = usePathname();
  const { t } = useI18n();
  const at = NAV_ITEMS.findIndex(({ href }) => pathname === href || pathname.startsWith(href + "/"));

  return (
    <nav
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 lg:hidden"
      style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom, 0px))" }}
      aria-label={t("nav.sectionTraining")}
    >
      <div className="tab-bar pointer-events-auto mx-auto max-w-md" style={{ ["--n" as string]: NAV_ITEMS.length }}>
        {/* One thumb that glides to the active tab (instead of one per tab). */}
        {at >= 0 && <span aria-hidden className="tab-thumb" style={{ ["--at" as string]: at }} />}
        {NAV_ITEMS.map(({ href, icon: Icon, labelKey }, i) => (
          <Link key={href} href={href} aria-current={i === at ? "page" : undefined} className="tab">
            <Icon className="h-[22px] w-[22px]" strokeWidth={1.9} />
            <span>{t(labelKey)}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
