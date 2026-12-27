"use client";

import { useEffect, useState } from "react";
import { CalendarDays, HeartPulse } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { STEEL, splitTone, toneVars } from "@/lib/split-hue";
import { SettingsRow } from "./settings-row";
import { authenticatedFetch } from "@/lib/native/native-auth-token";
import { syncTrainingCalendar } from "@/lib/native/calendar";
import { useI18n } from "@/lib/i18n-provider";
import { CARDIO_CALENDAR_LABELS } from "@/features/calendar/cardio-labels";
import { DEFAULT_SETTINGS, type InitialSettings } from "@/features/settings/types";
import { hhmmToMinutes, minutesToHhmm } from "@/features/calendar/time-format";

const weekdays = [
  "weekdayMon",
  "weekdayTue",
  "weekdayWed",
  "weekdayThu",
  "weekdayFri",
  "weekdaySat",
  "weekdaySun",
] as const;
const hhmm = minutesToHhmm;
const toMinutes = (value: string) => hhmmToMinutes(value) ?? 1080;

export function CalendarSettingsSection({ kind }: { kind: "training" | "cardio" }) {
  const { t } = useI18n();
  const cardio = kind === "cardio";
  const [settings, setSettings] = useState<InitialSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    void authenticatedFetch("/api/settings", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => json?.data && setSettings(json.data))
      .catch(() => {});
  }, []);
  const enabled = cardio ? settings.cardioSyncEnabled : settings.calendarSyncEnabled;
  const selected = cardio ? settings.cardioWeekdays : settings.trainingWeekdays;
  const time = cardio ? settings.cardioTimeMinutes : settings.trainingTimeMinutes;
  const duration = cardio ? settings.cardioDurationMinutes : settings.trainingDurationMinutes;
  function setEnabled(value: boolean) {
    setSettings(
      cardio
        ? { ...settings, cardioSyncEnabled: value }
        : { ...settings, calendarSyncEnabled: value }
    );
  }
  function toggle(day: number) {
    const value = selected.includes(day)
      ? selected.filter((item) => item !== day)
      : [...selected, day].sort((a, b) => a - b);
    setSettings(
      cardio ? { ...settings, cardioWeekdays: value } : { ...settings, trainingWeekdays: value }
    );
  }
  function setTime(value: string) {
    setSettings(
      cardio
        ? { ...settings, cardioTimeMinutes: toMinutes(value) }
        : { ...settings, trainingTimeMinutes: toMinutes(value) }
    );
  }
  function setDuration(value: number) {
    setSettings(
      cardio
        ? { ...settings, cardioDurationMinutes: value }
        : { ...settings, trainingDurationMinutes: value }
    );
  }
  async function save() {
    setSaving(true);
    const body = cardio
      ? {
          cardioSyncEnabled: settings.cardioSyncEnabled,
          cardioWeekdays: settings.cardioWeekdays,
          cardioTimeMinutes: settings.cardioTimeMinutes,
          cardioDurationMinutes: settings.cardioDurationMinutes,
          cardioLabel: settings.cardioLabel,
        }
      : {
          calendarSyncEnabled: settings.calendarSyncEnabled,
          trainingWeekdays: settings.trainingWeekdays,
          trainingTimeMinutes: settings.trainingTimeMinutes,
          trainingDurationMinutes: settings.trainingDurationMinutes,
        };
    const res = await authenticatedFetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (res.ok) void syncTrainingCalendar();
  }
  const prefix = cardio ? "cardio" : "training";
  return (
    <div className="tone space-y-6" style={toneVars(cardio ? splitTone("cardio") : STEEL)}>
      <div className="ios-group">
        <div className="ios-row">
          <span id={`${prefix}-enabled`} className="flex-1 text-[1.0625rem] font-semibold">
            {t(cardio ? "settings.cardioSyncToggle" : "settings.calendarSyncToggle")}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-labelledby={`${prefix}-enabled`}
            data-on={enabled || undefined}
            onClick={() => setEnabled(!enabled)}
            className="switch"
          />
        </div>
      </div>
      <div role="group" aria-labelledby={`${prefix}-days`}>
        <p id={`${prefix}-days`} className="mb-2.5 font-semibold">
          {t("settings.trainingDaysLabel")}
        </p>
        <div className="day-toggles">
          {weekdays.map((key, index) => (
            <button
              key={key}
              type="button"
              aria-pressed={selected.includes(index)}
              onClick={() => toggle(index)}
            >
              {t(`settings.${key}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-2.5" htmlFor={`${prefix}-time`}>
          <span className="block font-semibold">
            {t(cardio ? "settings.cardioTime" : "settings.trainingTime")}
          </span>
          <Input
            id={`${prefix}-time`}
            type="time"
            value={hhmm(time)}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
        <label className="space-y-2.5" htmlFor={`${prefix}-duration`}>
          <span className="block font-semibold">
            {t(cardio ? "settings.cardioDuration" : "settings.trainingDuration")}
          </span>
          <span className="relative block">
            <Input
              id={`${prefix}-duration`}
              type="number"
              inputMode="numeric"
              min={1}
              max={1439}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="no-spin pr-14"
            />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink2">
              min
            </span>
          </span>
        </label>
      </div>
      {cardio && (
        <label className="block space-y-2.5" htmlFor="cardio-label">
          <span className="block font-semibold">{t("settings.cardioLabelLabel")}</span>
          <NativeSelect
            id="cardio-label"
            value={settings.cardioLabel}
            onChange={(e) => setSettings({ ...settings, cardioLabel: e.target.value })}
          >
            {CARDIO_CALENDAR_LABELS.map((label) => (
              <option key={label || "default"} value={label}>
                {label || "Cardio"}
              </option>
            ))}
          </NativeSelect>
        </label>
      )}
      <div className="ios-group">
        <SettingsRow
          href={`/settings/calendar?kind=${kind}`}
          icon={cardio ? HeartPulse : CalendarDays}
          label={t("settings.editDays")}
        />
      </div>
      <p className="ios-section-footer">
        {Capacitor.isNativePlatform()
          ? t(cardio ? "settings.cardioHint" : "settings.calendarHint")
          : t(cardio ? "settings.cardioWebHint" : "settings.calendarWebHint")}
      </p>
      <Button className="w-full" size="lg" onClick={save} disabled={saving}>
        {saving ? t("common.saving") : t("common.save")}
      </Button>
    </div>
  );
}
