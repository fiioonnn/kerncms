import { readFile } from "node:fs/promises";
import { getWorkspace } from "@/server/sites";
import { mediaPath, mimeOf, readMedia } from "@/server/media";

/** Serves a file from the draft checkout's media folder to signed-in users. */
export async function GET(_request: Request, ctx: RouteContext<"/api/media/[...name]">) {
  const { name: segments } = await ctx.params;
  const download = new URL(_request.url).searchParams.has("download");
  const name = download ? segments.join("/") : segments.map((s) => decodeURIComponent(s)).join("/");
  const ws = await getWorkspace();
  try {
    if (download) {
      const { body } = await readMedia(ws.site.id, ws.dir, ws.config, name);
      return new Response(new Uint8Array(body), { headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(segments.at(-1)!),
        "Cache-Control": "private, no-store",
      } });
    }
    const file = await readFile(mediaPath(ws.dir, ws.config, name));
    return new Response(new Uint8Array(file), {
      headers: { "Content-Type": mimeOf(name), "Cache-Control": "private, max-age=31536000, immutable" },
    });
  } catch {
    return new Response("Nicht gefunden", { status: 404 });
  }
}
