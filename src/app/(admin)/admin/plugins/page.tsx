import { notFound } from "next/navigation";
import { Puzzle } from "lucide-react";
import { requireAdmin } from "@/server/auth";
import { pluginCatalog } from "@/server/plugin-catalog";
import { PageContainer } from "@/components/layout/page-container";
import { Badge, Card, PageHeader } from "@/components/ui/display";
import { UploadForm } from "./upload-form";

export const metadata = { title: "Plugins" };

export default async function AdminPlugins() {
  if (!(await requireAdmin()).isSuperAdmin) notFound();
  const catalog = pluginCatalog();
  return (
    <PageContainer>
      <PageHeader title="Plugins" description="Veröffentlichen Sie Pakete für alle Websites im Plugin-Store. Die Installation erfolgt je Website." />
      <UploadForm />
      <h2 className="mt-8 mb-4 text-lg font-semibold">Im Store verfügbar</h2>
      <Card className="divide-y divide-border">
        {catalog.map(plugin => (
          <div key={plugin.id} className="flex items-center gap-4 p-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"><Puzzle className="size-5" /></span>
            <div className="min-w-0 flex-1 wrap-anywhere">
              <h3 className="font-medium">{plugin.name}</h3>
              <p className="text-sm text-muted">{plugin.description}</p>
            </div>
            <Badge>v{plugin.version}</Badge>
          </div>
        ))}
      </Card>
    </PageContainer>
  );
}
