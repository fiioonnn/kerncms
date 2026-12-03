"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { SegmentedControl } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";

const ranges = [
  { value: "today", label: "Heute" },
  { value: "24h", label: "24 Std." },
  { value: "7", label: "7 Tage" },
  { value: "30", label: "30 Tage" },
  { value: "90", label: "90 Tage" },
];

/** Range switch that keeps the choice in the URL (?days=30, ?days=today, ?days=24h). */
export function RangeControl({ period }: { period: number | "today" | "24h" }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  return (
    <SegmentedControl
      label="Zeitraum"
      items={ranges}
      value={String(period)}
      className={cn(pending && "opacity-70")}
      onValueChange={(value) => {
        const next = new URLSearchParams(params);
        next.set("days", value);
        startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
      }}
    />
  );
}
