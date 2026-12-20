import "server-only";
import { avatarUrl } from "./avatar";
import { canOpenPlugin } from "@/lib/plugin-access";
import { installedPlugins } from "./plugins";
import { can } from "@/lib/permissions";
import type { KernClientData } from "@/components/kern/kern-provider";
import { assistantFor } from "./assistant/settings";
import { getChangeSet, listPages } from "./content";
import { mediaValue } from "./media";
import { canLeaveSite } from "./queries";
import { getWorkspace } from "./sites";

/** Everything client components need to know about the current site, loaded once per request in the layout. */
export async function loadKernClientData(): Promise<KernClientData> {
  const ws = await getWorkspace();
  const installed = installedPlugins(ws.site.id);
  const changes = await getChangeSet(ws.dir, ws.site.branch);
  const [pages, assistant, canLeave] = await Promise.all([listPages(ws.dir, ws.config, changes), assistantFor(ws), canLeaveSite()]);
  return {
    user: { id: ws.user.id, avatar: await avatarUrl(ws.user.id), name: ws.user.name, email: ws.user.email, canManagePlugins: ws.user.canManagePlugins, isAdmin: ws.user.isAdmin },
    role: ws.role,
    customRoleId: ws.customRoleId,
    pluginLinks: installed.filter(plugin => (plugin.script !== "package" || plugin.endpoint) && canOpenPlugin(ws, plugin.id)).map(({ id, name, icon }) => ({ id, name, icon })),
    canLeave,
    permissions: ws.permissions,
    site: {
      id: ws.site.id,
      key: ws.site.key,
      name: ws.site.name,
      liveUrl: ws.site.liveUrl,
      branch: ws.site.branch,
      requireApproval: ws.site.requireApproval,
      source: ws.site.source,
      publicKey: ws.site.publicKey,
      githubRepo: can(ws, "settings.repository") ? ws.site.githubRepo : null,
    },
    sites: ws.sites,
    config: {
      ...(can(ws, "settings.schema") ? ws.config : { ...ws.config, build: { command: "" }, preview: { command: "" } }),
      blocks: ws.config.blocks.map(block => {
        const owner = installed.find(plugin => plugin.blocks.some(item => item.type === block.type));
        return owner ? { ...block, pluginName: owner.name } : block;
      }),
      pluginVariables: installed.flatMap(plugin => plugin.variables.map(group => ({ ...group, pluginName: plugin.name }))),
    },
    pages: pages.map((p) => ({ name: p.name, title: p.title, path: p.path, status: p.status })),
    mediaPrefix: mediaValue(ws.config, ""),
    assistant: assistant !== null,
    assistantPage: assistant?.standalone ?? false,
  };
}
