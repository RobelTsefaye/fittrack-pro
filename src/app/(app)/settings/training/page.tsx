"use client";
import { RequireAuth } from "@/components/auth/require-auth";
import { BackButton } from "@/components/layout/back-button";
import { CalendarSettingsSection } from "@/features/settings/components/calendar-settings-section";
import { useI18n } from "@/lib/i18n-provider";
export default function TrainingSettingsPage() {
  const { t } = useI18n();
  return (
    <RequireAuth>
      <BackButton href="/settings" />
      <div className="max-w-2xl space-y-6">
        <h1 className="page-title">{t("settings.trainingDaysTitle")}</h1>
        <CalendarSettingsSection kind="training" />
      </div>
    </RequireAuth>
  );
}
