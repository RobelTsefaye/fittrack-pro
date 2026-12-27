"use client";

import { Capacitor } from "@capacitor/core";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Activity, ArrowLeft, Bike, Check, Footprints, PersonStanding, PictureInPicture2 } from "lucide-react";
import { BackButton } from "@/components/layout/back-button";
import { FitTitle } from "@/components/plate/fit-title";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { STEEL, splitTone, toneVars } from "@/lib/split-hue";
import { ROUTES } from "@/lib/constants";
import { useI18n } from "@/lib/i18n-provider";
import {
  startCardioSessionOnWatch,
  stopCardioSessionOnWatch,
  CardioNotNativeError,
  type CardioActivityType,
  type CardioSessionConfig,
} from "@/lib/native/cardio-connectivity";
import { useCardioLive } from "@/features/cardio/cardio-live-context";
import {
  HEART_RATE_ZONE_BANDS,
  heartRateZoneLabel,
  heartRateZoneBpmRange,
  type HeartRateZone,
} from "@/lib/heart-rate-zones";
import {
  isCardioPipSupported,
  startCardioPip,
  stopCardioPip,
  onCardioPipStopped,
} from "@/lib/native/cardio-pip";

/** Matches HeartRateZones.color(for:) on the Watch and ZoneIndicatorView
 *  exactly — same reasoning as the shared bpm-band constants: one visual
 *  language for "which zone" across both devices, cool-to-warm like
 *  Apple's own Watch Heart Rate Zones feature. */
const ZONE_COLORS: Record<HeartRateZone, string> = {
  1: "#4A9EFF",
  2: "#2DD4C4",
  3: "#34D058",
  4: "#FF9F40",
  5: "#FF5A5A",
};

const ACTIVITIES: Array<{ type: CardioActivityType; Icon: typeof Footprints; labelKey: string }> = [
  { type: "running", Icon: Footprints, labelKey: "cardio.running" },
  { type: "cycling", Icon: Bike, labelKey: "cardio.cycling" },
  { type: "elliptical", Icon: Activity, labelKey: "cardio.crosstrainer" },
  { type: "walking", Icon: PersonStanding, labelKey: "cardio.walking" },
];

function formatElapsed(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

const noopSubscribe = () => () => {};

const CARDIO_TYPES: CardioActivityType[] = ["running", "cycling", "elliptical", "walking"];

/** `?start=running&indoor=1&minutes=30` — set by the "Cardio danach" picker after a workout. */
function autoStartFromUrl(): CardioSessionConfig | null {
  const params = new URLSearchParams(window.location.search);
  const type = params.get("start") as CardioActivityType | null;
  if (!type || !CARDIO_TYPES.includes(type)) return null;
  const minutes = Number(params.get("minutes"));
  return {
    activityType: type,
    isIndoor: type === "elliptical" || params.get("indoor") === "1",
    durationMinutes: Number.isInteger(minutes) && minutes > 0 && minutes <= 240 ? minutes : null,
    targetZone: null,
    stepGoal: null,
  };
}

export default function CardioWorkoutPage() {
  // Read after hydration: the static native build is prerendered as "web".
  const isNative = useSyncExternalStore(
    noopSubscribe,
    () => Capacitor.isNativePlatform(),
    () => true
  );
  const { t, locale } = useI18n();
  const router = useRouter();
  const live = useCardioLive();
  /** Set once this page's own picker starts a session — but the live view
   *  below shows for *either* this being true or `live` already being
   *  active on mount, e.g. the user tapped CardioActiveBanner for a session
   *  started directly on the Watch, which this page never called
   *  startCardioSessionOnWatch for. */
  const [activityType, setActivityType] = useState<CardioActivityType | null>(null);
  const [step, setStep] = useState<"pick" | "config">("pick");
  const [selectedType, setSelectedType] = useState<CardioActivityType | null>(null);
  const [isIndoor, setIsIndoor] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  const [targetZone, setTargetZone] = useState<HeartRateZone | null>(null);
  const [stepGoal, setStepGoal] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [pipActive, setPipActive] = useState(false);
  const [pipStarting, setPipStarting] = useState(false);
  const isLive = !!live?.isRunning || activityType != null;
  /** Guards against double-navigating: both the "ended on the Watch"
   *  live-update path and this page's own finish/cancel buttons lead to the
   *  same router.push, and could otherwise race if a live update lands
   *  right as the user taps a button. */
  const endedRef = useRef(false);
  /** Distinguishes "no live update has arrived yet" (right after this page's
   *  own start, briefly) from "one arrived, then the session actually
   *  ended" (`live` goes back to null either way) — without this, the
   *  auto-navigate-away effect below would fire immediately on every
   *  phone-initiated start, before the first push had a chance to land. */
  const receivedLiveRef = useRef(false);

  useEffect(() => {
    if (live) receivedLiveRef.current = true;
  }, [live]);

  useEffect(() => {
    if (!isLive || live != null || !receivedLiveRef.current || endedRef.current) return;
    // The session ended — on the Watch itself (its own "Beenden"/
    // "Abbrechen" button, or the 2s wedged-session watchdog), or via this
    // page's own handleEnd, which already set endedRef and doesn't need
    // this to fire again — leave automatically instead of showing a frozen,
    // now-stale live view with nothing left to interact with.
    endedRef.current = true;
    void stopCardioPip();
    router.push(ROUTES.workouts);
  }, [isLive, live, router]);

  useEffect(() => {
    void isCardioPipSupported().then(setPipSupported);
  }, []);

  // Opened from "Cardio danach" (finish summary): start on the Watch right
  // away instead of asking again. The params are dropped first, so a reload
  // can't start a second session. Deferred to a timer (and only marked done
  // inside it) so React's dev double-mount still starts exactly once.
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartedRef.current) return;
    const config = autoStartFromUrl();
    if (!config) return;
    const timer = window.setTimeout(() => {
      autoStartedRef.current = true;
      window.history.replaceState(null, "", window.location.pathname);
      setSelectedType(config.activityType);
      setIsIndoor(config.isIndoor);
      setDurationMinutes(config.durationMinutes);
      setTargetZone(null);
      setStepGoal(null);
      setStep("config");
      void handleStart(config);
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on open
  }, []);

  // The native side also auto-closes PiP the moment a `cardioLiveUpdate`
  // with isRunning:false arrives (see CardioPictureInPicturePlugin.start's
  // relay subscription) — this listener is what keeps the button's own
  // pressed state in sync with that, and with the system chrome's own close
  // control, not a second trigger for closing PiP itself.
  useEffect(() => onCardioPipStopped(() => setPipActive(false)), []);

  async function togglePip() {
    if (pipActive) {
      await stopCardioPip();
      setPipActive(false);
      return;
    }
    setPipStarting(true);
    try {
      await startCardioPip();
      setPipActive(true);
    } catch {
      setError(t("cardio.pipFailed"));
    } finally {
      setPipStarting(false);
    }
  }

  function handlePick(type: CardioActivityType) {
    setSelectedType(type);
    setIsIndoor(type === "elliptical");
    setDurationMinutes(null);
    setTargetZone(null);
    setStepGoal(null);
    setError(null);
    setStep("config");
  }

  async function handleStart(config?: CardioSessionConfig) {
    const session: CardioSessionConfig | null =
      config ?? (selectedType ? { activityType: selectedType, isIndoor, durationMinutes, targetZone, stepGoal } : null);
    if (!session) return;
    setError(null);
    setStarting(true);
    try {
      await startCardioSessionOnWatch(session);
      setActivityType(session.activityType);
    } catch (err) {
      if (err instanceof CardioNotNativeError) {
        setError(t("cardio.needsNativeApp"));
      } else {
        // Native-side errors (Swift) are German-only across this whole app
        // (Watch/WatchConnectivity messages are never localized) — shown
        // as-is here, same as every other Watch-request error surfaced
        // elsewhere in the app.
        setError(err instanceof Error ? err.message : t("cardio.startFailed"));
      }
    } finally {
      setStarting(false);
    }
  }

  async function handleEnd(discard: boolean) {
    if (!confirm(discard ? t("cardio.cancelConfirm") : t("cardio.finishConfirm"))) return;
    endedRef.current = true;
    setEnding(true);
    void stopCardioPip();
    setPipActive(false);
    try {
      await stopCardioSessionOnWatch(discard);
    } catch {
      // Best-effort — the Watch's own Beenden/Abbrechen controls are the
      // fallback if this round-trip fails; nothing on the phone needs to
      // stay in sync since it holds no data of its own for this session.
    }
    router.push(ROUTES.workouts);
  }

  // ── Activity picker ─────────────────────────────────────────────────
  if (!isLive) {
    return (
      <div className="tone max-w-2xl" style={toneVars(splitTone("cardio"))}>
        {step === "pick" ? (
          <>
            <BackButton href={ROUTES.workouts} />
            <h1 className="page-title">{t("cardio.pickTitle")}</h1>
            <p className="mt-3 max-w-[48ch] text-ink2">
              {isNative ? t("cardio.pickSubtitle") : t("cardio.needsNativeApp")}
            </p>
            <div className="bands mt-7">
              {ACTIVITIES.map(({ type, Icon, labelKey }, i) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => handlePick(type)}
                  className="band cardio-band w-full text-left"
                  style={{ "--i": i } as CSSProperties}
                >
                  <FitTitle as="span" max={36}>
                    {t(labelKey)}
                  </FitTitle>
                  <Icon className="h-9 w-9 shrink-0" strokeWidth={2.2} />
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="space-y-8">
            <div>
              <Button
                variant="outline"
                size="icon"
                className="mb-5 flex"
                aria-label={t("cardio.back")}
                onClick={() => setStep("pick")}
              >
                <ArrowLeft />
              </Button>
              <h1 className="page-title">
                {t(ACTIVITIES.find((a) => a.type === selectedType)?.labelKey ?? "cardio.configTitle")}
              </h1>
              <p className="mt-3 max-w-[48ch] text-ink2">
                {selectedType === "walking" ? t("cardio.configSubtitleWalking") : t("cardio.configSubtitle")}
              </p>
            </div>
            {selectedType !== "elliptical" ? (
              <Choice
                label={t("cardio.locationLabel")}
                value={isIndoor ? "in" : "out"}
                onChange={(v) => setIsIndoor(v === "in")}
                options={[
                  { value: "out", label: t("cardio.outdoor") },
                  { value: "in", label: t("cardio.indoor") },
                ]}
              />
            ) : null}
            {selectedType === "walking" ? (
              <Choice
                label={t("cardio.stepGoalLabel")}
                value={stepGoal}
                onChange={setStepGoal}
                options={[
                  { value: null, label: t("cardio.stepGoalNone") },
                  ...[5000, 8000, 10000, 12000, 15000].map((g) => ({
                    value: g,
                    label: g.toLocaleString(locale),
                  })),
                ]}
              />
            ) : (
              <>
                <Choice
                  label={t("cardio.durationLabel")}
                  value={durationMinutes}
                  onChange={setDurationMinutes}
                  options={[
                    { value: null, label: t("cardio.durationFree") },
                    ...[30, 45, 60, 75, 90].map((m) => ({
                      value: m,
                      label: t("cardio.durationMinutes", { minutes: m }),
                    })),
                  ]}
                />
                <Choice<HeartRateZone | null>
                  label={t("cardio.targetZoneLabel")}
                  value={targetZone}
                  onChange={setTargetZone}
                  options={[
                    { value: null, label: t("cardio.targetZoneNone") },
                    ...([1, 2, 3, 4, 5] as HeartRateZone[]).map((z) => ({
                      value: z,
                      label: t("cardio.zoneLabel", { zone: z }),
                    })),
                  ]}
                />
              </>
            )}
            <div className="space-y-3">
              {error ? (
                <p role="alert" className="rounded-[18px] bg-destructive/12 px-4 py-3 font-medium text-destructive">
                  {error}
                </p>
              ) : null}
              <Button className="w-full" size="lg" disabled={starting} onClick={() => void handleStart()}>
                {starting ? t("cardio.starting") : t("cardio.start")}
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Live view ────────────────────────────────────────────────────────
  const zone = live?.zone as HeartRateZone | undefined;
  // The whole screen wears the zone's colour, so it reads from the treadmill's far end.
  const tone = zone ? { hue: ZONE_COLORS[zone], ink: "#0b0c0f" } : live?.stepCount != null ? splitTone("cardio") : STEEL;
  const steps = live?.stepCount;
  const chips = live
    ? [
        live.targetZone
          ? `${t("cardio.targetZoneChip", { zone: live.targetZone })}, ${heartRateZoneLabel(live.targetZone as HeartRateZone)}`
          : null,
        live.durationSeconds
          ? t("cardio.remainingChip", {
              time: formatElapsed(Math.max(0, live.durationSeconds - live.elapsedSeconds)),
            })
          : null,
      ].filter((x) => x != null)
    : [];
  /** Where exactly within the current zone's bpm range the live heart rate
   *  sits (0 = just entered the zone, 1 = about to cross into the next
   *  one) — drives the pointer on the zone band below. */
  const zonePointerFraction =
    zone && live
      ? (() => {
          const { min, max } = heartRateZoneBpmRange(zone);
          return Math.min(1, Math.max(0, (live.heartRate - min) / (max - min)));
        })()
      : null;

  return (
    <section className="field cardio-live" style={toneVars(tone)}>
      <div className="flex min-h-11 items-start gap-3">
        <div className="min-w-0 flex-1 text-lg font-bold leading-snug">
          {chips.map((c) => (
            <p key={c}>{c}</p>
          ))}
        </div>
        {pipSupported ? (
          <button
            type="button"
            className="field-btn"
            data-icon
            data-solid={pipActive || undefined}
            aria-pressed={pipActive}
            disabled={pipStarting}
            onClick={() => void togglePip()}
            aria-label={pipActive ? t("cardio.pipStop") : t("cardio.pipStart")}
            title={pipActive ? t("cardio.pipStop") : t("cardio.pipStart")}
          >
            <PictureInPicture2 className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      {!live ? (
        <p className="section-title self-center">{t("cardio.waitingForData")}</p>
      ) : (
        <div className="self-center">
          {steps != null ? (
            <>
              <p className="cardio-figure" style={{ "--len": String(steps).length } as CSSProperties}>
                {steps.toLocaleString(locale)}
              </p>
              <p className="section-title">
                {live.stepGoal ? t("cardio.stepGoalChip", { goal: live.stepGoal.toLocaleString(locale) }) : t("cardio.stepsLabel")}
              </p>
              {live.stepGoal ? (
                <div className="cardio-track mt-5">
                  <span
                    data-on
                    style={{ width: `${Math.min(100, (steps / live.stepGoal) * 100)}%` }}
                  />
                </div>
              ) : null}
            </>
          ) : (
            <>
              {/* Below the first zone the heart rate itself is the news. */}
              <p key={zone} className="cardio-figure" style={{ "--len": zone ? 1 : 3 } as CSSProperties}>
                {zone ?? Math.round(live.heartRate)}
              </p>
              <p className="section-title">
                {zone ? `${t("cardio.zoneLabel", { zone })}, ${heartRateZoneLabel(zone)}` : t("cardio.noZone")}
              </p>
              {zone ? null : <p className="mt-1 font-medium">{t("cardio.noZoneHint")}</p>}
              <div className="mt-5 flex gap-1.5" aria-hidden>
                {HEART_RATE_ZONE_BANDS.map((band) => (
                  <div key={band.zone} className="cardio-track flex-1">
                    {/* Zones behind you are full, the current one fills up to the next. */}
                    <span
                      style={{
                        width: `${
                          !zone || band.zone > zone
                            ? 0
                            : band.zone < zone
                              ? 100
                              : Math.max(8, (zonePointerFraction ?? 0) * 100)
                        }%`,
                      }}
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <div>
        {live ? (
          <dl className="cardio-stats">
            {[
              [t("cardio.elapsedLabel"), formatElapsed(live.elapsedSeconds)],
              [t("cardio.heartRateLabel"), Math.round(live.heartRate)],
              [t("cardio.caloriesLabel"), Math.round(live.activeCalories)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {error ? <p className="mb-3 font-semibold">{error}</p> : null}
        <div className="flex gap-2.5">
          <button type="button" className="field-btn !h-15 flex-1" data-solid disabled={ending} onClick={() => void handleEnd(false)}>
            <Check className="h-5 w-5" strokeWidth={2.6} />
            {t("cardio.finish")}
          </button>
          <button type="button" className="field-btn !h-15" disabled={ending} onClick={() => void handleEnd(true)}>
            {t("cardio.cancel")}
          </button>
        </div>
      </div>
    </section>
  );
}
