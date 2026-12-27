"use client";

import { useId, useState, type PointerEvent, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n-provider";
import type { ProgressPoint, VolumePoint } from "@/features/exercises/progress-types";

const W = 1000;
const H = 260;

/** "2026-12-26" → "26. Dez." without a time zone moving it to the day before. */
function useDay() {
  const { locale } = useI18n();
  return (iso: string) =>
    new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString(locale === "de" ? "de-DE" : "en-US", {
      day: "numeric",
      month: "short",
    });
}

/** Reading a value: drag across (or arrow through) the chart, the header follows. */
function Scrubber({
  count,
  at,
  onAt,
  label,
  value,
  children,
}: {
  count: number;
  at: number;
  onAt: (i: number | null) => void;
  label: string;
  value: string;
  children: ReactNode;
}) {
  const read = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    onAt(Math.max(0, Math.min(count - 1, Math.round(x * (count - 1)))));
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={count - 1}
      aria-valuenow={at}
      aria-valuetext={value}
      className="cursor-crosshair touch-pan-y rounded-2xl outline-offset-8"
      onPointerDown={read}
      onPointerMove={read}
      onPointerLeave={() => onAt(null)}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        onAt(Math.max(0, Math.min(count - 1, at + step)));
      }}
    >
      {children}
    </div>
  );
}

/** Estimated 1RM per training as one line, drawn in the ink of the field it lies on. */
export function StrengthCurve({ data, unit }: { data: ProgressPoint[]; unit: string }) {
  const { t, locale } = useI18n();
  const day = useDay();
  const id = useId();
  const [picked, setPicked] = useState<number | null>(null);
  if (data.length < 2) return <p className="max-w-md font-medium">{t("exercises.trendEmpty")}</p>;

  const values = data.map((p) => p.bestEstimated1RM);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, H - 16 - ((v - min) / span) * (H - 40)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const at = Math.min(picked ?? data.length - 1, data.length - 1);
  const point = data[at]!;
  const text = `${(Math.round(point.bestEstimated1RM * 10) / 10).toLocaleString(locale)} ${unit}`;

  return (
    <figure>
      <figcaption className="flex items-baseline justify-between gap-3 text-[0.9375rem] font-semibold">
        <span>{t("exercises.trendTitle")}</span>
        <span>
          {day(point.date)}: {text}
        </span>
      </figcaption>
      <Scrubber
        count={data.length}
        at={at}
        onAt={setPicked}
        label={t("exercises.trendTitle")}
        value={`${day(point.date)}: ${text}`}
      >
        <div className="relative mt-4 h-40 sm:h-56">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden>
            <defs>
              <clipPath id={id}>
                <rect x="-20" y="-20" width={W + 40} height={H + 40} />
              </clipPath>
            </defs>
            <path d={`${line} L${W} ${H} L0 ${H}Z`} fill="currentColor" fillOpacity=".1" className="chart-area" />
            <path
              d={line}
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              pathLength={1}
              className="chart-line"
            />
          </svg>
          <span
            aria-hidden
            className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-current bg-tone transition-[left,top] duration-200 ease-[var(--ease-out)]"
            style={{ left: `${(pts[at]![0] / W) * 100}%`, top: `${(pts[at]![1] / H) * 100}%` }}
          />
        </div>
      </Scrubber>
      <div className="mt-2 flex justify-between text-sm font-medium opacity-80" aria-hidden>
        <span>{day(data[0]!.date)}</span>
        <span>{day(data[data.length - 1]!.date)}</span>
      </div>
    </figure>
  );
}

/** Volume per training as bars in the exercise's colour. */
export function VolumeBars({ data, unit }: { data: VolumePoint[]; unit: string }) {
  const { t, locale } = useI18n();
  const day = useDay();
  const [picked, setPicked] = useState<number | null>(null);
  if (data.length < 2) return <p className="text-ink2">{t("exercises.volumeEmpty")}</p>;

  const max = Math.max(...data.map((p) => p.volume)) || 1;
  const at = Math.min(picked ?? data.length - 1, data.length - 1);
  const point = data[at]!;
  const text = `${Math.round(point.volume).toLocaleString(locale)} ${unit}`;

  return (
    <figure>
      <figcaption>
        <span className="font-display block text-4xl leading-none font-extrabold">{text}</span>
        <span className="mt-1.5 block text-ink2">{day(point.date)}</span>
      </figcaption>
      <Scrubber
        count={data.length}
        at={at}
        onAt={setPicked}
        label={t("exercises.volumeTitle")}
        value={`${day(point.date)}: ${text}`}
      >
        <div className="mt-6 flex h-40 items-end gap-[3px] sm:gap-1.5">
          {data.map((p, i) => (
            <span
              key={`${p.date}-${i}`}
              className="chart-bar min-w-0 flex-1 rounded-t-lg rounded-b-[3px] bg-tone transition-opacity duration-200"
              style={{ height: `${Math.max(3, (p.volume / max) * 100)}%`, ["--i" as string]: i, opacity: i === at ? 1 : 0.38 }}
            />
          ))}
        </div>
      </Scrubber>
      <div className="mt-2 flex justify-between text-sm text-ink2" aria-hidden>
        <span>{day(data[0]!.date)}</span>
        <span>{day(data[data.length - 1]!.date)}</span>
      </div>
    </figure>
  );
}
