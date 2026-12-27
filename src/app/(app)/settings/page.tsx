"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { CalendarDays, Download, HeartPulse, KeyRound, Settings2 } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { FitTitle } from "@/components/plate/fit-title";
import { Plate } from "@/components/plate/plate";
import { STEEL, toneVars } from "@/lib/split-hue";
import { loadCachedUser } from "@/lib/cached-user";
import { useI18n } from "@/lib/i18n-provider";
import { SettingsRow } from "@/features/settings/components/settings-row";

/** A darker steel, so the plate stands out from the field it lies on. */
const ACCOUNT_PLATE = { hue: "#8d939c", ink: "#0b0c0f" };

export default function SettingsPage() {
  const { t } = useI18n();
  const { data: session } = useSession();
  const [cachedUser] = useState(() => (typeof window === "undefined" ? {} : loadCachedUser()));
  const name = session?.user?.name ?? cachedUser.name ?? null;
  const email = session?.user?.email ?? cachedUser.email ?? null;
  const initials =
    name
      ?.split(" ")
      .map((part) => part[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) ?? "?";

  return (
    <RequireAuth>
      <div className="max-w-2xl space-y-6">
        <h1 className="page-title">{t("settings.title")}</h1>
        {/* The account as a steel plate: the one training-neutral colour. */}
        <section className="field flex min-h-28 items-center gap-4 p-5" style={toneVars(STEEL)}>
          <div className="min-w-0 flex-1 pr-24">
            <FitTitle as="p" max={40}>
              {name ?? t("settings.profile")}
            </FitTitle>
            {email ? <p className="mt-1 truncate font-medium">{email}</p> : null}
          </div>
          <Plate label={initials} tone={ACCOUNT_PLATE} className="absolute -right-7 top-1/2 h-36 w-36 -translate-y-1/2" />
        </section>
        <div className="ios-group">
          <SettingsRow
            href="/settings/preferences"
            icon={Settings2}
            label={t("settings.menuPreferences")}
          />
          <SettingsRow
            href="/settings/training"
            icon={CalendarDays}
            label={t("settings.menuTraining")}
          />
          <SettingsRow href="/settings/cardio" icon={HeartPulse} label={t("settings.menuCardio")} />
          <SettingsRow href="/settings/tokens" icon={KeyRound} label={t("settings.menuTokens")} />
          <SettingsRow href="/settings/export" icon={Download} label={t("settings.menuExport")} />
        </div>
        <p className="ios-section-footer">{t("settings.crossDeviceDesc")}</p>
      </div>
    </RequireAuth>
  );
}
