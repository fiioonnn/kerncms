"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarDays, Check } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent, SegmentedControl } from "@/components/ui/overlay";

const ranges = [
  { value: "today", label: "Heute" },
  { value: "24h", label: "24 Std.", shortLabel: "24 h" },
  { value: "7", label: "7 Tage", shortLabel: "7 T" },
  { value: "30", label: "30 Tage", shortLabel: "30 T" },
  { value: "90", label: "90 Tage", shortLabel: "90 T" },
];

/** Range switch that keeps the choice in the URL (?days=30, ?days=today, ?days=24h). */
export function RangeControl({ period }: { period: number | "today" | "24h" }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  function selectRange(value: string) {
    setOpen(false);
    if (pending || value === String(period)) return;
    const next = new URLSearchParams(params);
    next.set("days", value);
    next.delete("google");
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  }

  return (
    <>
      <SegmentedControl
        compact
        label="Zeitraum"
        items={ranges}
        value={String(period)}
        onValueChange={selectRange}
        className="hidden @min-[32rem]/controls:flex"
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger disabled={pending} aria-label="Zeitraum wählen"
          className="flex h-[34px] items-center gap-1.5 rounded-xl bg-subtle px-3 text-[13px] font-medium hover:text-accent @min-[32rem]/controls:hidden">
          <CalendarDays className="size-4 text-muted" />
          {ranges.find((range) => range.value === String(period))?.label}
        </PopoverTrigger>
        <PopoverContent className="w-56 p-2" align="start">
          <p className="px-3 py-2 text-sm text-muted">Zeitraum</p>
          {ranges.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={String(period) === value}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm hover:bg-subtle aria-pressed:bg-accent-soft aria-pressed:text-accent"
              onClick={() => selectRange(value)}>
              {label}
              {String(period) === value && <Check className="size-4" />}
            </button>
          ))}
        </PopoverContent>
      </Popover>
    </>
  );
}
