import { createElement } from "react";
import { notFound } from "next/navigation";
import { pluginIcon } from "@/components/plugins/icons";
import { PageContainer } from "@/components/layout/page-container";
import { TopbarTitle } from "@/components/layout/topbar-slot";
import { Badge } from "@/components/ui/display";

import { canOpenPlugin } from "@/lib/plugin-access";
import { BookingInbox, pluginRoutes } from "@/components/plugins/routes";
import { getSiteContext } from "@/server/sites";
import { installedPlugins, pluginRecords } from "@/server/plugins";

export const metadata = { title: "Plugins" };

export default async function PluginPage({ params }: { params: Promise<{ id: string }> }) {
  const [ctx, { id }] = await Promise.all([getSiteContext(), params]);
  if (!canOpenPlugin(ctx, id)) notFound();
  const plugin = installedPlugins(ctx.site.id).find(item => item.id === id);
  if (!plugin) notFound();
  const Icon = pluginIcon(plugin.icon);
  const View = plugin.endpoint ? BookingInbox : pluginRoutes.get(id);
  if (!View) notFound();
  const records = pluginRecords(ctx.site.id, plugin.id);
  return (
    <PageContainer>
      <TopbarTitle>
        <div className="flex min-w-0 items-center gap-2.5">
          {createElement(Icon, { className: "size-[18px] shrink-0 text-muted" })}
          <h1 className="truncate font-semibold tracking-tight">{plugin.name}</h1>
          {records && <Badge>{records.length}</Badge>}
        </div>
      </TopbarTitle>
      {createElement(View, { key: ctx.site.id, records, plugin })}
    </PageContainer>
  );
}
