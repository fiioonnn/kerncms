"use client";

import { useId, useState } from "react";
import { formatDuration } from "@/lib/admin-format";

/** One bucket: `date` is "2026-12-03" (a day) or "2026-12-03T14" (an hour). `previous`: same bucket one period earlier. */
export type DailyPoint = { date: string; value: number; previous?: number };

const W = 1000;

/** Axis maximum with four whole-number ticks (1, 2 or 5 × 10^n per tick). */
function niceMax(max: number) {
  const raw = Math.max(1, max / 4);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  return Math.max(1, Math.ceil(step)) * 4;
}

/** Duration axis: ticks on whole 15 s / 30 s / minute steps. */
function niceDurationMax(max: number) {
  const raw = Math.max(1, max / 4);
  const step = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800].find((s) => s >= raw) ?? Math.ceil(raw / 1800) * 1800;
  return step * 4;
}

/** Short axis label: "30 s", "1:30", "5 min". */
function axisDuration(seconds: number) {
  if (seconds < 60) return `${seconds} s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}:${String(s).padStart(2, "0")}` : `${m} min`;
}

function formatDay(iso: string) {
  const [date, hour] = iso.split("T");
  if (hour !== undefined) return `${Number(hour)} Uhr`;
  const [, m, d] = date.split("-").map(Number);
  return `${d}.${m}.`;
}

/** Tooltip heading: "3.12." or "14–15 Uhr". */
function formatBucket(iso: string) {
  const hour = iso.split("T")[1];
  return hour === undefined ? formatDay(iso) : `${Number(hour)}–${Number(hour) + 1} Uhr`;
}

/**
 * Single-series area chart (visitors per day) with a crosshair tooltip.
 * Purely presentational: it renders whatever points it gets.
 */
export function VisitorsChart({
  data,
  label,
  height = 260,
  bars = false,
  unit = "Besucher",
  format = "count",
  previousLabel,
}: {
  data: DailyPoint[];
  label: string;
  height?: number;
  bars?: boolean;
  /** Shown after the value in the tooltip (counts only). */
  unit?: string;
  /** "duration": values are seconds, shown as "34 Sek." / "1:30". */
  format?: "count" | "duration";
  /** Name of the comparison period in the tooltip, e.g. "Vortag". The plot only shows the selected period. */
  previousLabel?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const gradient = useId();
  const H = height;
  const duration = format === "duration";

  const compare = Boolean(previousLabel) && data.some((p) => p.previous !== undefined);
  const peak = Math.max(0, ...data.map((p) => p.value));
  const max = duration ? niceDurationMax(peak) : niceMax(peak);
  const ticks = [0, max / 4, max / 2, (max * 3) / 4, max];
  const span = Math.max(1, data.length - 1);
  const slot = W / Math.max(1, data.length);
  const x = (i: number) => bars || data.length === 1 ? (i + 0.5) * slot : (i / span) * W;
  const y = (v: number) => H - (v / max) * H;

  const line = data.map((p, i) => `${i === 0 ? "M" : "L"}${x(i)} ${y(p.value)}`).join(" ");
  const area = `${line} L${x(data.length - 1)} ${H} L0 ${H} Z`;
  const show = (v: number) => (duration ? formatDuration(v) : `${v.toLocaleString("de-DE")} ${unit}`);
  const active = hover === null ? null : data.at(hover);
  const last = data.at(-1)!;

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    setHover(Math.max(0, Math.min(data.length - 1, bars ? Math.floor(ratio * data.length) : Math.round(ratio * span))));
  }

  if (!data.length) return null;
  const labels = ticks.map((t) => duration ? axisDuration(t) : t.toLocaleString("de-DE", { notation: "compact", maximumFractionDigits: 1 }));
  return (
    <figure className="@container grid grid-cols-[max-content_minmax(0,1fr)] gap-x-2 gap-y-3 pt-1 text-xs tabular-nums" aria-label={label}>
      <div className="-my-2 flex flex-col-reverse items-end justify-between text-[11px] leading-4 whitespace-nowrap text-muted">
        {labels.map((value, i) => <span key={ticks[i]}>{value}</span>)}
      </div>
      <div className="relative">
        {/* Plot */}
        <div
          className="relative touch-pan-y"
          style={{ height: H }}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {ticks.map((t) => (
              <line key={t} x1={0} x2={W} y1={y(t)} y2={y(t)} stroke="var(--color-border)" strokeDasharray={t ? "4 4" : undefined} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {bars ? data.map((point, i) => (
              <rect key={point.date} x={x(i) - slot * 0.3} y={y(point.value)} width={slot * 0.6}
                height={H - y(point.value)} rx={4} fill="var(--color-accent)" />
            )) : <>
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.2} />
                <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <path d={area} fill={`url(#${gradient})`} />
            <path
              d={line}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            </>}
            {hover !== null && (
              <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke="var(--color-border-strong)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            )}
          </svg>

          {!bars && last && <span
            className="absolute size-3 -translate-1/2 rounded-full border-2 border-surface bg-accent"
            style={{ left: `${(x(data.length - 1) / W) * 100}%`, top: `${(y(last.value) / H) * 100}%` }}
          />}

          {active && hover !== null && (
            <>
              {!bars && <span
                className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border-2 border-surface bg-accent"
                style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(active.value) / H) * 100}%` }}
              />}
              <div
                className="pointer-events-none absolute top-2 z-10 flex -translate-x-1/2 flex-col rounded-xl border border-border bg-surface px-4 py-2.5 shadow-popover"
                style={{ left: `clamp(70px, ${(x(hover) / W) * 100}%, calc(100% - 70px))` }}
              >
                <span className="text-sm text-muted">{formatBucket(active.date)}</span>
                <span className="text-base font-semibold whitespace-nowrap">{show(active.value)}</span>
                {compare && (
                  <span className="text-sm whitespace-nowrap text-muted">
                    {previousLabel}: {show(active.previous ?? 0)}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* X axis */}
      <div className="relative col-start-2 h-4 text-muted">
        {[3, 7].map((count) => (
          <div key={count} className={count === 3 ? "@min-[26rem]:hidden" : "hidden @min-[26rem]:block"}>
            {Array.from({ length: Math.min(count, data.length) }, (_, k) => {
              const i = Math.round(k * span / Math.max(1, Math.min(count, data.length) - 1));
              return (
                <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap"
                  style={{ left: `clamp(1.25rem, ${(x(i) / W) * 100}%, calc(100% - 1.25rem))` }}>
                  {formatDay(data[i].date)}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </figure>
  );
}
