"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Bike, Footprints } from "lucide-react";
import { ROUTES } from "@/lib/constants";
import { useI18n } from "@/lib/i18n-provider";
import { splitTone, toneVars } from "@/lib/split-hue";
import { cn } from "@/lib/utils";
import type { CardioActivityType } from "@/lib/native/cardio-connectivity";

/** The three gym options after a strength day — all indoor, like the Watch's own offer. */
const OPTIONS: Array<{ type: CardioActivityType; Icon: typeof Footprints; labelKey: string }> = [
  { type: "running", Icon: Footprints, labelKey: "cardio.after.running" },
  { type: "cycling", Icon: Bike, labelKey: "cardio.after.cycling" },
  { type: "elliptical", Icon: Activity, labelKey: "cardio.crosstrainer" },
];

const DURATIONS: Array<number | null> = [null, 20, 30, 45];

/** Cardio page URL that starts the session on the Watch right away (see workouts/cardio/page.tsx). */
export function cardioStartHref(type: CardioActivityType, minutes: number | null): string {
  const params = new URLSearchParams({ start: type, indoor: "1" });
  if (minutes) params.set("minutes", String(minutes));
  return `${ROUTES.cardioWorkout}?${params.toString()}`;
}

/**
 * "Cardio dranhängen?" — shown after finishing a plan day flagged
 * `cardioAfter` (the finish summary and the finished workout page). One tap
 * opens the cardio page, which starts the session in the FitTrack Watch app
 * and shows heart rate, zone and calories live.
 *
 * `beforeStart` runs first (e.g. saving the summary note); returning `false`
 * keeps the user here.
 */
export function CardioAfterPicker({
  beforeStart,
  className,
}: {
  beforeStart?: () => Promise<boolean | void> | boolean | void;
  className?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [minutes, setMinutes] = useState<number | null>(null);
  const [busy, setBusy] = useState<CardioActivityType | null>(null);

  async function pick(type: CardioActivityType) {
    if (busy) return;
    setBusy(type);
    try {
      if ((await beforeStart?.()) === false) {
        setBusy(null);
        return;
      }
    } catch {
      setBusy(null);
      return;
    }
    router.push(cardioStartHref(type, minutes));
  }

  return (
    <section className={cn("field space-y-4 !rounded-[28px] p-5", className)} style={toneVars(splitTone("cardio"))}>
      <div>
        <h3 className="section-title">{t("cardio.after.title")}</h3>
        <p className="mt-1 text-sm font-medium">{t("cardio.after.subtitle")}</p>
      </div>
      <div className="flex gap-1.5" role="group" aria-label={t("cardio.durationLabel")}>
        {DURATIONS.map((m) => (
          <button
            key={m ?? "free"}
            type="button"
            aria-pressed={minutes === m}
            data-solid={minutes === m || undefined}
            onClick={() => setMinutes(m)}
            className="field-btn flex-1 !px-1"
          >
            {m == null ? t("cardio.durationFree") : t("cardio.durationMinutes", { minutes: m })}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {OPTIONS.map(({ type, Icon, labelKey }) => (
          <button
            key={type}
            type="button"
            disabled={busy != null}
            data-solid={busy === type || undefined}
            onClick={() => void pick(type)}
            className="field-btn !h-24 flex-col !rounded-[20px] !px-1 !text-sm"
          >
            <Icon className="h-7 w-7" />
            {t(labelKey)}
          </button>
        ))}
      </div>
    </section>
  );
}
