"use client";
import { RequireAuth } from "@/components/auth/require-auth";
import { BackButton } from "@/components/layout/back-button";
import { ApiTokensCard } from "@/features/settings/components/api-keys-card";
import { useI18n } from "@/lib/i18n-provider";
export default function TokenSettingsPage() {
  const { t } = useI18n();
  return (
    <RequireAuth>
      <BackButton href="/settings" />
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="page-title">{t("settings.apiTokensTitle")}</h1>
          <p className="mt-3 max-w-[52ch] text-ink2">{t("settings.apiTokensDesc")}</p>
        </div>
        <ApiTokensCard />
      </div>
    </RequireAuth>
  );
}
