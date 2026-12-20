import { getChangeSet } from "@/server/content";
import { listFolders, listMedia } from "@/server/media";
import { getWorkspace } from "@/server/sites";

export async function GET(request: Request) {
  const ws = await getWorkspace();
  const expected = request.headers.get("x-kern-site");
  if (expected && expected !== ws.site.id) return Response.json({ ok: false, error: "Website gewechselt. Bitte lade die Seite neu." }, { status: 409 });
  // ?folders=1: only the folder list (the media library asks for it next to the files).
  if (new URL(request.url).searchParams.has("folders")) {
    const folders = await listFolders(ws.site.id);
    return Response.json(new URL(request.url).searchParams.get("folders") === "styled" ? folders : folders.map((f) => f.path), { headers: { "Cache-Control": "no-store" } });
  }
  const changes = await getChangeSet(ws.dir, ws.site.branch);
  const items = await listMedia(ws.site.id, ws.dir, ws.config, changes);
  return Response.json(items, { headers: { "Cache-Control": "no-store" } });
}
