"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Play, Plus } from "lucide-react";
import Link from "@/components/app-link";
import { BarbellScene, type ScenePlate } from "@/components/plate/barbell-scene";
import { FitTitle } from "@/components/plate/fit-title";
import { ROUTES } from "@/lib/constants";
import { useI18n } from "@/lib/i18n-provider";
import { loadPlansCache, savePlanDetailCache, savePlansCache } from "@/lib/offline/screen-caches";
import { startPlanSession } from "@/lib/offline/start-plan-session";
import { STEEL, splitTone, toneVars } from "@/lib/split-hue";
import { planHref, workoutHref } from "@/lib/workout-href";
import type { WorkoutListItemDTO } from "@/features/workouts/workouts-list-data";
import { trainingWeek } from "@/features/workouts/training-week";
import { resolveToday, type TodayPlan } from "@/features/workouts/today";

type PlanRow = TodayPlan;

const WEEKDAY_KEYS = [
  "weekdayMon", "weekdayTue", "weekdayWed", "weekdayThu", "weekdayFri", "weekdaySat", "weekdaySun",
] as const;

/** How long the waiting plate needs to slide on and hit home before the page changes. */
const LAUNCH_MS = 640;

/**
 * The opening screen: a field in today's plate colour with the week's barbell on it.
 * Shows, in this order: the running session, today's session from the plan (one tap
 * to start), one that was missed this week, today's finished session, or the rest day
 * and what comes next. The decision itself is resolveToday.
 */
export function TodayHero({ workouts }: { workouts: WorkoutListItemDTO[] }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [plans, setPlans] = useState<PlanRow[]>([]);
  // The list can be up to 45 s old (server cache); a running session must not be.
  const [active, setActive] = useState<WorkoutListItemDTO | null | undefined>(undefined);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let stale = false;
    let fresh = false;
    // The last known plan first, so the day's colour is there at once.
    void loadPlansCache<PlanRow[]>().then((cached) => {
      if (!stale && !fresh && cached) setPlans(cached);
    });
    fetch("/api/plans")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { data?: PlanRow[] } | null) => {
        if (stale || !j?.data) return;
        fresh = true;
        setPlans(j.data);
        void savePlansCache(j.data).catch(() => {});
      })
      .catch(() => {});
    fetch("/api/workouts?status=active&limit=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { data?: WorkoutListItemDTO[] } | null) => {
        if (!stale && j?.data) setActive(j.data[0] ?? null);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, []);

  const now = new Date();
  const known = active !== undefined ? [...(active ? [active] : []), ...workouts.filter((w) => w.completedAt)] : workouts;
  const state = resolveToday(plans, known, now);
  const { plan, offer } = state;
  // A forgotten session steps aside for today's; with nothing to offer it can still be finished.
  const running = state.running ?? (offer ? null : (known.find((w) => !w.completedAt) ?? null));
  const today = running ? null : (offer?.session ?? null);
  const doneToday = !!state.done;

  // Keep the plan with its exercises on the device, so starting never depends on the server.
  const planId = plan?.id;
  useEffect(() => {
    if (!planId) return;
    fetch(`/api/plans/${planId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { data?: unknown } | null) => (j?.data ? savePlanDetailCache(planId, j.data) : undefined))
      .catch(() => {});
  }, [planId]);

  const dayName = (d: number) => t(`settings.${WEEKDAY_KEYS[d]}`);
  const offerLine =
    offer?.kind === "missed"
      ? t("workouts.today.missed", { day: dayName(offer.missed!) })
      : offer?.kind === "rotation"
        ? t("workouts.today.next")
        : plan?.name;
  const next = state.next && {
    name: state.next.session.name,
    label:
      state.next.weekday == null
        ? t("workouts.today.next")
        : state.next.inDays === 1
          ? t("workouts.today.tomorrow")
          : dayName(state.next.weekday),
  };

  const fallback = t("workouts.workoutFallback");
  const title = running
    ? running.name?.trim() || fallback
    : today
      ? today.name
      : doneToday
        ? state.done!.name?.trim() || fallback
        : plan
          ? t("workouts.today.restTitle")
          : t("workouts.title");
  const tone = running || today || doneToday ? splitTone(title) : STEEL;
  const nextLine = next ? `${next.label}: ${next.name}` : null;
  const status = running ? t("workouts.today.running") : doneToday ? t("workouts.today.doneShort") : null;
  const date = now.toLocaleDateString(locale === "de" ? "de-DE" : "en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const label = String(now.getDate());
  const plates: ScenePlate[] = trainingWeek(workouts)
    .sessions.slice(-7)
    .map((w) => ({
      id: w.id,
      hue: splitTone(w.name).hue,
      label: String(new Date(w.startedAt).getDate()),
    }));
  const waiting: ScenePlate | null = running
    ? { id: `next-${running.id}`, hue: tone.hue, label }
    : today
      ? { id: `next-${today.id}`, hue: tone.hue, label }
      : null;

  async function start(sessionId: string) {
    setStarting(true);
    const landed = new Promise((r) => setTimeout(r, LAUNCH_MS));
    const started = await startPlanSession(sessionId).catch(() => ({ kind: "refused" }) as const);
    if (started.kind === "refused") {
      setStarting(false);
      return router.push(planHref(plan!.id));
    }
    await landed;
    router.push(started.kind === "server" ? workoutHref(started.id) : ROUTES.newWorkout);
    window.dispatchEvent(new Event("fittrack-active-workout-changed"));
  }

  return (
    <section className="field today" style={toneVars(tone)}>
      <div className="min-w-0">
        <FitTitle key={title} max={148}>{title}</FitTitle>
        <p className="mt-2 text-[1.0625rem] font-semibold leading-snug">
          {status ? (
            <span className="inline-flex items-center gap-1.5">
              {doneToday && !running ? <Check className="h-5 w-5" strokeWidth={2.6} /> : null}
              {status}
            </span>
          ) : (
            date
          )}
          {!running && !today && nextLine ? <span className="block">{nextLine}</span> : null}
          {today ? <span className="block">{offerLine}</span> : null}
        </p>
      </div>

      <BarbellScene
        plates={plates}
        next={waiting}
        launch={starting}
        label={t("workouts.today.scene", { count: plates.length })}
      />

      <div className="today-foot">
        {running ? (
          <Link href={workoutHref(running.id)} className="field-btn" data-solid data-main>
            <Play className="h-5 w-5" fill="currentColor" />
            {t("workouts.today.resume")}
          </Link>
        ) : today ? (
          <>
            <button
              type="button"
              className="field-btn"
              data-solid
              data-main
              onClick={() => void start(today.id)}
              disabled={starting}
            >
              <Play className="h-5 w-5" fill="currentColor" />
              {starting ? t("plans.starting") : t("workouts.today.start")}
            </button>
            <Link
              href={ROUTES.newWorkout}
              className="field-btn"
              data-icon
              aria-label={t("workouts.today.free")}
              title={t("workouts.today.free")}
            >
              <Plus className="h-6 w-6" />
            </Link>
          </>
        ) : (
          <Link href={ROUTES.newWorkout} className="field-btn" data-solid data-main>
            <Plus className="h-5 w-5" />
            {t("workouts.today.free")}
          </Link>
        )}
      </div>
    </section>
  );
}
