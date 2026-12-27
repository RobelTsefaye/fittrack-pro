"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { BackButton } from "@/components/layout/back-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { authenticatedFetch } from "@/lib/native/native-auth-token";
import { syncTrainingCalendar } from "@/lib/native/calendar";
import { todayLocalISO } from "@/lib/date-only";
import { useI18n } from "@/lib/i18n-provider";
import { toast } from "sonner";
import { Plate } from "@/components/plate/plate";
import { splitTone } from "@/lib/split-hue";
import {
  hhmmToMinutes as minutes,
  minutesToHhmm as hhmm,
} from "@/features/calendar/time-format";

type Override = {
  skip: boolean;
  movedToDate: string | null;
  timeMinutes: number | null;
  durationMinutes: number | null;
};
type Entry = {
  sourceDate: string;
  defaultTitle: string;
  defaultStartMinutes: number;
  defaultDurationMinutes: number;
  override: Override | null;
};
const weekday = (date: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "short" }).format(
    new Date(`${date}T00:00:00`)
  );

export default function CalendarEditorPage() {
  const { t, locale } = useI18n();
  const params = useSearchParams();
  const kind = params.get("kind") === "cardio" ? "cardio" : "training";
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selected, setSelected] = useState<Entry | null>(null);
  const [skip, setSkip] = useState(false);
  const [movedToDate, setMovedToDate] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState("");
  const [saving, setSaving] = useState(false);

  // Bumped after save/reset to refetch the plan.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await authenticatedFetch(
          `/api/calendar/plan?kind=${kind}&today=${todayLocalISO()}&horizonDays=28`,
          { credentials: "include" }
        );
        const json = res.ok ? await res.json() : null;
        if (!cancelled) setEntries(json?.data?.entries ?? []);
      } catch {
        if (!cancelled) toast.error(t("common.loadFailed"));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind, reloadKey, t]);

  function open(entry: Entry) {
    setSelected(entry);
    setSkip(entry.override?.skip ?? false);
    setMovedToDate(entry.override?.movedToDate ?? "");
    setTime(entry.override?.timeMinutes != null ? hhmm(entry.override.timeMinutes) : "");
    setDuration(entry.override?.durationMinutes?.toString() ?? "");
  }
  function badge(entry: Entry) {
    if (entry.override?.skip) return t("calendarEditor.badgeSkipped");
    if (entry.override?.movedToDate) return t("calendarEditor.badgeMoved");
    if (entry.override?.timeMinutes != null || entry.override?.durationMinutes != null)
      return t("calendarEditor.badgeCustom");
    return t("calendarEditor.badgeDefault");
  }
  /** Sends an override change; on success closes the dialog and refreshes. */
  async function mutate(url: string, init: RequestInit) {
    setSaving(true);
    try {
      const res = await authenticatedFetch(url, { credentials: "include", ...init });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSelected(null);
      setReloadKey((k) => k + 1);
      void syncTrainingCalendar();
    } catch {
      toast.error(t("common.saveFailed"));
    } finally {
      setSaving(false);
    }
  }
  function save() {
    if (!selected) return;
    const durationMinutes = duration === "" ? null : Number(duration);
    if (!Number.isInteger(durationMinutes) && durationMinutes !== null) return;
    void mutate("/api/calendar/overrides", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        date: selected.sourceDate,
        skip,
        movedToDate: movedToDate || null,
        timeMinutes: time ? minutes(time) : null,
        durationMinutes,
      }),
    });
  }
  function reset() {
    if (!selected) return;
    void mutate(`/api/calendar/overrides?kind=${kind}&date=${selected.sourceDate}`, {
      method: "DELETE",
    });
  }
  return (
    <RequireAuth>
      <BackButton href="/settings" />
      <div className="max-w-2xl space-y-6">
        <h1 className="page-title">
          {kind === "training"
            ? t("calendarEditor.titleTraining")
            : t("calendarEditor.titleCardio")}
        </h1>
        <div className="ios-group">
          {entries.map((entry) => (
            <button
              key={entry.sourceDate}
              type="button"
              onClick={() => open(entry)}
              className="ios-row w-full text-left"
            >
              <Plate
                tone={kind === "cardio" ? splitTone("cardio") : splitTone(entry.defaultTitle)}
                state={entry.override?.skip ? "open" : "solid"}
                label={Number(entry.sourceDate.slice(8))}
                className="h-12 w-12"
              />
              <div className="min-w-0 flex-1">
                <p className="row-name truncate">{entry.defaultTitle}</p>
                <p className="text-sm text-ink2">
                  {t("calendarEditor.entryLine", {
                    day: weekday(entry.sourceDate, locale),
                    time: hhmm(entry.override?.timeMinutes ?? entry.defaultStartMinutes),
                    minutes: entry.override?.durationMinutes ?? entry.defaultDurationMinutes,
                  })}
                </p>
              </div>
              {entry.override ? (
                <span className="shrink-0 text-sm font-semibold">{badge(entry)}</span>
              ) : null}
            </button>
          ))}
        </div>
      </div>
      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selected?.defaultTitle}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span id="calendar-skip" className="font-semibold">
                {t("calendarEditor.skip")}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={skip}
                aria-labelledby="calendar-skip"
                data-on={skip || undefined}
                onClick={() => setSkip(!skip)}
                className="switch"
              />
            </div>
            <label className="block space-y-2">
              <span className="font-semibold">{t("calendarEditor.moveTo")}</span>
              <Input
                type="date"
                min={todayLocalISO()}
                value={movedToDate}
                onChange={(event) => setMovedToDate(event.target.value)}
              />
            </label>
            <label className="block space-y-2">
              <span className="font-semibold">{t("calendarEditor.time")}</span>
              <Input
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
              />
            </label>
            <label className="block space-y-2">
              <span className="font-semibold">{t("calendarEditor.duration")}</span>
              <Input
                type="number"
                min={1}
                max={1439}
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
                placeholder={`${selected?.defaultDurationMinutes ?? ""}`}
              />
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={reset} disabled={saving}>
              {t("calendarEditor.reset")}
            </Button>
            <Button onClick={save} disabled={saving}>
              {t("calendarEditor.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RequireAuth>
  );
}
