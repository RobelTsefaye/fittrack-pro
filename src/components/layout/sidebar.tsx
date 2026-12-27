"use client";

import { useState } from "react";
import Link from "@/components/app-link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { LogOut } from "lucide-react";
import { APP_NAME, ROUTES } from "@/lib/constants";
import { useI18n } from "@/lib/i18n-provider";
import { clearSwCache } from "@/components/pwa-register";
import { BrandMark } from "@/components/plate/plate";
import { NAV_ITEMS } from "@/components/layout/bottom-tab-bar";
import { loadCachedUser } from "@/lib/cached-user";

/** Desktop navigation (≥ lg): the same four places as the tab bar, and the account. */
export function Sidebar() {
  const pathname = usePathname();
  const { t } = useI18n();
  const { data: session } = useSession();

  // On native the cookie session behind useSession() can silently die while
  // the Bearer token stays valid, leaving this blank even when fully logged
  // in — see cached-user.ts.
  const [cachedUser] = useState(() => (typeof window === "undefined" ? {} : loadCachedUser()));
  const name = session?.user?.name ?? cachedUser.name;
  const email = session?.user?.email ?? cachedUser.email;

  return (
    <aside className="flex w-60 shrink-0 flex-col px-4 py-6">
      <Link
        href={ROUTES.dashboard}
        className="group flex items-center gap-3 rounded-full px-3 py-1 text-lg font-bold tracking-tight"
      >
        <BrandMark className="h-9 w-9 transition-transform duration-700 ease-[var(--ease-out)] group-hover:rotate-[360deg]" />
        {APP_NAME}
      </Link>

      <nav className="mt-10 flex-1 space-y-1" aria-label={t("nav.sectionTraining")}>
        {NAV_ITEMS.map(({ href, icon: Icon, labelKey }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className="flex h-12 items-center gap-3.5 rounded-full px-4 text-[0.9375rem] font-semibold text-ink2 transition-colors hover:bg-[var(--sys-fill)] hover:text-foreground aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
            >
              <Icon className="h-5 w-5 shrink-0" strokeWidth={2} />
              {t(href === ROUTES.settings ? "nav.settings" : labelKey)}
            </Link>
          );
        })}
      </nav>

      <div className="flex items-center gap-2 pl-4">
        <div className="min-w-0 flex-1" suppressHydrationWarning>
          <p className="truncate text-sm font-semibold">{name ?? ""}</p>
          <p className="truncate text-[0.8125rem] text-ink3">{email ?? ""}</p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await clearSwCache();
            signOut({ callbackUrl: "/login" });
          }}
          aria-label={t("navbar.signOut")}
          title={t("navbar.signOut")}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink2 transition-colors hover:bg-[var(--sys-fill)] hover:text-foreground"
        >
          <LogOut className="h-4.5 w-4.5" />
        </button>
      </div>
    </aside>
  );
}
