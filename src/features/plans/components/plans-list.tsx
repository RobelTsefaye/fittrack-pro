"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "@/components/app-link";
import { ArrowRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n-provider";
import { savePlansCache, loadPlansCache } from "@/lib/offline/screen-caches";
import { planHref } from "@/lib/workout-href";
import { splitTone, toneVars } from "@/lib/split-hue";
import { FitTitle } from "@/components/plate/fit-title";

type PlanRow = {
  id: string;
  name: string;
  description: string | null;
  updatedAt: string;
  _count: { sessions: number };
  sessions?: Array<{ id: string; name: string; weekdays?: number[] }>;
};

const WEEKDAY_KEYS = [
  "weekdayMon", "weekdayTue", "weekdayWed", "weekdayThu", "weekdayFri", "weekdaySat", "weekdaySun",
] as const;

export function PlansList() {
  const { t } = useI18n();
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);

  // Distinguishes "fetch failed" from "user genuinely has no plans" — without
  // it, a network error or 500 would render the "no plans yet" empty state to
  // a user who has plans.
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    // Cache-first, always — paints the last-known list instantly instead of
    // blocking on the network, then a fresh fetch below quietly replaces it.
    const cached = await loadPlansCache<PlanRow[]>();
    if (cached) {
      setPlans(cached);
      setLoadError(false);
      setLoading(false);
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      if (!cached) setLoadError(true);
      setLoading(false);
      return;
    }
    try {
      const res = await fetch("/api/plans");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const data: PlanRow[] = json.data ?? [];
      setPlans(data);
      setLoadError(false);
      void savePlansCache(data);
    } catch {
      if (!cached) setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setCreating(true);
    const res = await fetch("/api/plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: trimmed,
        description: description.trim() || undefined,
      }),
    });
    setCreating(false);
    if (!res.ok) return;
    setDialogOpen(false);
    setName("");
    setDescription("");
    await load();
  }

  return (
    <div className="space-y-8 lg:space-y-12">
      <div className="flex items-end justify-between gap-4">
        <h1 className="page-title">{t("plans.title")}</h1>
        <Button size="icon-lg" onClick={() => setDialogOpen(true)} aria-label={t("plans.newPlan")} title={t("plans.newPlan")}>
          <Plus />
        </Button>
      </div>

      {loading ? (
        <div className="skeleton -mx-2 h-80 !rounded-[36px] lg:mx-0" aria-hidden />
      ) : loadError ? (
        <div className="space-y-5">
          <p className="section-title max-w-md">{t("common.loadFailed")}</p>
          <Button size="lg" onClick={() => void load()}>
            {t("common.retry")}
          </Button>
        </div>
      ) : plans.length === 0 ? (
        <div className="max-w-lg space-y-5">
          <h2 className="section-title">{t("plans.emptyTitle")}</h2>
          <p className="text-ink2">{t("plans.emptyHint")}</p>
          <Button size="lg" onClick={() => setDialogOpen(true)}>
            <Plus />
            {t("plans.newPlan")}
          </Button>
        </div>
      ) : (
        <ul className="space-y-12">
          {plans.map((p) => (
            <li key={p.id}>
              {/* The plan's days, stacked: the week's colours at a glance. */}
              <Link href={planHref(p.id)} className="group block">
                <h2 className="flex items-center gap-2 px-1 text-2xl font-bold tracking-tight">
                  <span className="min-w-0 truncate">{p.name}</span>
                  <ArrowRight className="h-6 w-6 shrink-0 text-ink3 transition-transform duration-300 ease-[var(--ease-out)] group-hover:translate-x-1.5" />
                </h2>
                {p.description ? <p className="mt-1 line-clamp-2 px-1 text-ink2">{p.description}</p> : null}
                {p.sessions?.length ? (
                  <div className="bands -mx-2 mt-4 lg:mx-0">
                    {p.sessions.map((s, i) => {
                      const tone = splitTone(s.name);
                      return (
                        <div key={s.id} className="band" style={{ ...toneVars(tone), ["--i" as string]: i }}>
                          <FitTitle as="h3" max={84}>
                            {s.name}
                          </FitTitle>
                          <span className="shrink-0 text-right text-lg font-bold tracking-tight">
                            {(s.weekdays ?? []).map((d) => t(`settings.${WEEKDAY_KEYS[d]}`)).join(", ")}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-4 rounded-[28px] bg-card p-6 text-ink2">{t("plans.noDays")}</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleCreate} className="grid gap-5">
            <DialogHeader>
              <DialogTitle>{t("plans.createPlanTitle")}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="plan-name">{t("plans.planName")}</Label>
                <Input
                  id="plan-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("plans.planNamePlaceholder")}
                  required
                  maxLength={120}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="plan-desc">{t("plans.descriptionOptional")}</Label>
                <Textarea
                  id="plan-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  maxLength={500}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? t("common.saving") : t("plans.create")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
