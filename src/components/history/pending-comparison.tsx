"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import type { Comparison } from "@/lib/content-comparison";

export function PendingComparison({ site, file }: { site: string; file: string }) {
  const [result, setResult] = useState<Comparison[] | string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ compare: "pending", site, file });
    async function load() {
      try {
        const response = await fetch(`/api/history/diff?${params}`, { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!controller.signal.aborted) setResult(response.ok ? data.changes : data.error);
      } catch {
        if (!controller.signal.aborted) setResult("Vergleich konnte nicht geladen werden. Klappe die Änderung erneut auf.");
      }
    }
    void load();
    return () => controller.abort();
  }, [site, file]);

  if (result === null) return <p role="status" className="flex items-center gap-2 p-3 text-sm text-muted"><Loader2 className="size-4 animate-spin" />Vergleich wird geladen…</p>;
  if (typeof result === "string" || !result.length) {
    return <p role="status" className="p-3 text-sm text-muted">{typeof result === "string" ? result : "Keine inhaltlichen Unterschiede zur Live-Version."}</p>;
  }

  return (
    <div className="@container divide-y divide-border px-3 text-sm [overflow-wrap:anywhere]">
      {result.map(({ field, before, after, image }, index) => (
        <div key={index} className="py-4">
          <p className="mb-2 font-semibold">{field}</p>
          <dl className="grid gap-2 @sm:grid-cols-2">
            {[before, after].map((value, i) => (
              <div key={i} className={i ? "min-w-0 rounded-lg bg-accent-soft/60 p-3" : "min-w-0 rounded-lg bg-subtle/60 p-3"}>
                <dt className={i ? "mb-1 text-xs font-medium text-accent" : "mb-1 text-xs font-medium text-muted"}>{i ? "Entwurf" : "Live"}</dt>
                <dd className="whitespace-pre-wrap leading-relaxed">
                  {value === null ? <span className="text-muted">{i ? "Entfernt" : "Nicht vorhanden"}</span> : image ? (
                    // The server already resizes the image and returns an inline WebP thumbnail.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img alt={i ? "Bild im Entwurf" : "Veröffentlichtes Bild"} src={value} className="max-h-44 w-full rounded-md object-contain" />
                  ) : value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}
