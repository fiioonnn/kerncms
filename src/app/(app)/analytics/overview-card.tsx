"use client";

import { useState } from "react";
import { VisitorsChart } from "@/components/charts/visitors-chart";
import { ChartColumn, ChartLine, Eye, Users, MessageCircle } from "lucide-react";
import { SegmentedControl } from "@/components/ui/overlay";
import { Card } from "@/components/ui/display";
import { RangeControl } from "./range-control";
import { cn } from "@/lib/utils";

export type OverviewMetric = {
  key: string;
  label: string;
  value: string;
  note?: React.ReactNode;
  help: string;
  /** Chart: one value per day, the unit for the tooltip and the chart's label. */
  data: { date: string; value: number; previous?: number }[];
  unit?: string;
  format?: "count" | "duration";
  chartLabel: string;
};

export function OverviewCard({ metrics, period, previousLabel, notice, empty, live }: {
  metrics: OverviewMetric[];
  period: number | "today" | "24h";
  previousLabel: string;
  notice: React.ReactNode;
  empty: boolean;
  live: number;
}) {
  const [active, setActive] = useState(metrics[0].key);
  const [chart, setChart] = useState("line");
  const current = metrics.find((m) => m.key === active) ?? metrics[0];

  return (
    <>
      <div role="group" aria-label="Kennzahl für das Diagramm" className="grid gap-3 sm:grid-cols-3 lg:col-span-2 lg:gap-6">
        {metrics.map((m) => (
          <button key={m.key} type="button" aria-pressed={m === current} title={m.help} onClick={() => setActive(m.key)}
            className={cn("flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-surface px-5 py-4 text-left shadow-card transition-colors focus-visible:outline-accent sm:flex-col sm:items-start",
              m === current ? "border-accent ring-1 ring-accent" : "border-border hover:border-border-strong")}>
            <span className={cn("flex items-center gap-2 text-sm font-medium", m === current ? "text-accent" : "text-muted")}>
              {m.key === "visitors" ? <Users className="size-4" /> : m.key === "views" ? <Eye className="size-4" /> : <MessageCircle className="size-4" />}
              {m.label}
            </span>
            <span className="flex flex-wrap items-center gap-x-3">
              <span className="text-3xl font-semibold tracking-tight tabular-nums">{m.value}</span>
              {m.note}
            </span>
          </button>
        ))}
      </div>
      <Card className="min-w-0 overflow-hidden">
        <div className="@container/controls flex flex-col gap-5 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col items-start @min-[36rem]/controls:flex-row @min-[36rem]/controls:items-center @min-[36rem]/controls:gap-2">
              <h2 className="text-lg font-semibold tracking-tight">{current.label}</h2>
              {live > 0 && <span className="flex items-center gap-1.5 text-xs text-muted"><span className="size-2 rounded-full bg-success" />{live} online</span>}
            </div>
            <div className="flex flex-1 items-center justify-between gap-2 @min-[21rem]/controls:justify-end">
              <RangeControl period={period} />
              <SegmentedControl compact label="Diagrammtyp" value={chart} onValueChange={setChart}
                items={[{ value: "line", label: "Linie", icon: ChartLine }, { value: "bar", label: "Balken", icon: ChartColumn }]} />
            </div>
          </div>
          {notice}
          {empty ? (
            <div role="status" className="grid h-36 place-items-center rounded-xl bg-subtle/50 text-sm text-muted">
              Keine Besuche in diesem Zeitraum
            </div>
          ) : (
            <VisitorsChart key={current.chartLabel} bars={chart === "bar"} height={204} data={current.data} unit={current.unit}
              format={current.format} label={current.chartLabel} previousLabel={previousLabel} />
          )}
        </div>
      </Card>
    </>
  );
}
