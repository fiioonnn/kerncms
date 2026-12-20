import { addPluginRecord, approvedPluginScopes, installedPlugins } from "@/server/plugins";
import { clientIp, corsHeaders, json, originAllowed, rateLimited, siteByPublicKey } from "@/server/public";
import { resolveEndpoints } from "@/server/plugin-endpoints";

type Context = { params: Promise<{ site: string; plugin: string; path?: string[] }> };

async function dispatch(request: Request, ctx: Context) {
  const { site: key, plugin, path = [] } = await ctx.params;

  const site = await siteByPublicKey(key);
  const installed = site && installedPlugins(site.id).find(item => item.id === plugin);
  const routes = resolveEndpoints(plugin, path, installed?.endpoint);
  if (!site || !installed || !routes.length) return json({ ok: false }, 404);
  if (!originAllowed(request, site)) return json({ ok: false }, 403);
  const allow = [...routes.map(route => route.method), "OPTIONS"].join(", ");
  const headers = { ...corsHeaders, "Access-Control-Allow-Methods": allow, Allow: allow, "Cache-Control": "no-store" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const route = routes.find(item => item.method === request.method);
  if (!route) return Response.json({ ok: false }, { status: 405, headers });
  if (rateLimited([plugin, site.id, route.method, clientIp(request)].join(":"), route.limit ?? 5, 60000)) {
    return json({ ok: false }, 429);
  }
  const store = (data: Record<string, string>) => {
    if (!approvedPluginScopes(site.id, plugin).includes("storage")) throw new Error("Plugin-Speicher nicht freigegeben.");
    addPluginRecord(site.id, plugin, data);
  };
  const response = await route.handle({ request, store });
  const result = new Response(response.body, { status: response.status, headers: response.headers });
  for (const [name, value] of Object.entries(headers)) result.headers.set(name, value);
  return result;
}

export { dispatch as GET, dispatch as POST, dispatch as PUT, dispatch as PATCH, dispatch as DELETE, dispatch as OPTIONS };
