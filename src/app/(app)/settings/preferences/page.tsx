"use client";

import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useTheme } from "next-themes";
import { RequireAuth } from "@/components/auth/require-auth";
import { BackButton } from "@/components/layout/back-button";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { authenticatedFetch } from "@/lib/native/native-auth-token";
import { useI18n } from "@/lib/i18n-provider";
import { DEFAULT_SETTINGS, type InitialSettings } from "@/features/settings/types";

const REST = { min: 30, max: 600, step: 15 };

export default function PreferencesPage() {
  const { t } = useI18n();
  const { setTheme } = useTheme();
  const [settings, setSettings] = useState<InitialSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    void authenticatedFetch("/api/settings", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => json?.data && setSettings(json.data))
      .catch(() => {});
  }, []);
  function stepRest(by: number) {
    const next = settings.restTimerDefault + by;
    setSettings({ ...settings, restTimerDefault: Math.min(REST.max, Math.max(REST.min, next)) });
  }
  async function save() {
    setSaving(true);
    const result = await authenticatedFetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        locale: settings.locale,
        weightUnit: settings.weightUnit,
        theme: settings.theme,
        restTimerDefault: settings.restTimerDefault,
      }),
    });
    setSaving(false);
    if (result.ok) setTheme(settings.theme.toLowerCase());
  }
  return (
    <RequireAuth>
      <BackButton href="/settings" />
      <div className="max-w-2xl space-y-5 sm:space-y-8">
        <h1 className="page-title">{t("settings.preferences")}</h1>
        <Choice
          label={t("settings.language")}
          value={settings.locale}
          onChange={(locale) => setSettings({ ...settings, locale })}
          options={[
            { value: "DE", label: t("settings.langGerman") },
            { value: "EN", label: t("settings.langEnglish") },
          ]}
        />
        <Choice
          label={t("settings.theme")}
          value={settings.theme}
          onChange={(theme) => setSettings({ ...settings, theme })}
          options={[
            { value: "DARK", label: t("settings.themeDark") },
            { value: "LIGHT", label: t("settings.themeLight") },
            { value: "SYSTEM", label: t("settings.themeSystem") },
          ]}
        />
        <Choice
          label={t("settings.weightUnit")}
          value={settings.weightUnit}
          onChange={(weightUnit) => setSettings({ ...settings, weightUnit })}
          options={[
            { value: "KG", label: "kg" },
            { value: "LB", label: "lb" },
          ]}
        />
        <div>
          <label htmlFor="settings-rest" className="font-semibold">
            {t("settings.restTimer")}
          </label>
          <div className="mt-2 flex items-center gap-3 rounded-[24px] bg-card p-2">
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              aria-label={`-${REST.step} s`}
              onClick={() => stepRest(-REST.step)}
            >
              <Minus />
            </Button>
            <span className="flex min-w-0 flex-1 items-baseline justify-center gap-1">
              <input
                id="settings-rest"
                type="number"
                inputMode="numeric"
                min={REST.min}
                max={REST.max}
                value={settings.restTimerDefault}
                onChange={(e) => setSettings({ ...settings, restTimerDefault: Number(e.target.value) })}
                className="big-field no-spin max-w-[5.5rem] rounded-xl focus-visible:bg-[var(--sys-fill)]"
              />
              <span className="text-lg font-semibold text-ink2">s</span>
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              aria-label={`+${REST.step} s`}
              onClick={() => stepRest(REST.step)}
            >
              <Plus />
            </Button>
          </div>
          <p className="mt-2.5 text-sm text-ink2">{t("settings.restTimerHint")}</p>
        </div>
        <Button className="w-full" size="lg" onClick={save} disabled={saving}>
          {saving ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </RequireAuth>
  );
}
