import type { ComponentType } from "react";
import { Card } from "@/components/ui/display";
import { formatDate, formatDateTime } from "@/components/collections/format";
import type { PluginManifest } from "@/lib/plugins";
import type { pluginRecords } from "@/server/plugins";
import { PluginChecks } from "./plugin-checks";

export type PluginViewProps = { records: ReturnType<typeof pluginRecords>; plugin: PluginManifest };

export function BookingInbox({ records, plugin }: PluginViewProps) {
  return (
    <div className="grid gap-4">
        {!records.length && <Card className="p-8 text-center text-muted">Noch keine Einträge vorhanden.</Card>}
        {records.map(record => (
          <Card key={record.id} className="p-5">
            <time className="text-sm text-muted" dateTime={record.createdAt}>Eingegangen am {formatDateTime(record.createdAt)}</time>
            <dl className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {Object.entries(record.data).map(([field, value]) => (
                <div key={field} className="min-w-0">
                  <dt className="text-sm text-muted">{plugin.recordLabels?.[field] ?? field}</dt>
                  <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{field === "date" ? formatDate(value + "T12:00:00") : value || "–"}</dd>
                </div>
              ))}
            </dl>
          </Card>
        ))}
      </div>
  );
}

export const pluginRoutes = new Map<string, ComponentType<PluginViewProps>>([
  ["booking", BookingInbox],
  ["test-kit", PluginChecks],
]);
