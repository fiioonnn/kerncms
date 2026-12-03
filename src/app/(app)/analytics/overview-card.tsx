"use client";

import { useState } from "react";
import { VisitorsChart } from "@/components/charts/visitors-chart";
import { Card } from "@/components/ui/display";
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

/** The four key numbers; the one picked drives the chart below. */
export function OverviewCard({ metrics, currentLabel, previousLabel }: { metrics: OverviewMetric[]; currentLabel: string; previousLabel: string }) {
  const [active, setActive] = useState(metrics[0].key);
  const current = metrics.find((m) => m.key === active) ?? metrics[0];

  return (
    <Card className="overflow-hidden">
      <div
        role="tablist"
        aria-label="Kennzahl für das Diagramm"
        className="grid grid-cols-2 divide-border border-b border-border lg:grid-cols-4 lg:divide-x max-lg:[&>*:nth-child(-n+2)]:border-b max-lg:[&>*:nth-child(odd)]:border-r"
      >
        {metrics.map((m) => {
          const selected = m.key === current.key;
          return (
            <button
              key={m.key}
              type="button"
              role="tab"
              aria-selected={selected}
              title={m.help}
              onClick={() => setActive(m.key)}
              className={cn(
                "relative flex min-w-0 cursor-pointer flex-col gap-0.5 px-5 py-4 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset",
                selected ? "bg-subtle/60" : "hover:bg-subtle/40",
              )}
            >
              <span className={cn("truncate text-sm", selected ? "font-medium text-foreground" : "text-muted")}>{m.label}</span>
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-2xl font-semibold tracking-tight tabular-nums">{m.value}</span>
                {m.note}
              </span>
              {selected && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
            </button>
          );
        })}
      </div>
      <div className="flex flex-col gap-2 px-5 pt-4 pb-5">
        {/* Legend: two series, so name both; line style matches the chart. */}
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-sm text-muted">
          <span className="flex items-center gap-2">
            <span className="h-0.5 w-4 rounded-full bg-accent" />
            {currentLabel}
          </span>
          <span className="flex items-center gap-2">
            <span className="w-4 border-t-[1.5px] border-dashed border-muted/60" />
            {previousLabel}
          </span>
        </div>
        <VisitorsChart
          key={current.key}
          height={200}
          data={current.data}
          unit={current.unit}
          format={current.format}
          label={current.chartLabel}
          previousLabel={previousLabel}
        />
      </div>
    </Card>
  );
}
