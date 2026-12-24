import path from "node:path";
import { getWorkspace } from "@/server/sites";
import { safeJoin } from "@/server/content";
import { isVideoFile } from "@/lib/media-types";
import { IMAGE_TYPES, mimeOf } from "@/server/media";
import { fileResponse } from "@/server/range";

/**
 * Serves a file from the site's public folder in the draft checkout, e.g. ?path=/logo.svg.
 * For values outside the media folder that the site itself serves (logos, icons).
 */
export async function GET(request: Request) {
  const value = new URL(request.url).searchParams.get("path") ?? "";
  const ext = value.slice(value.lastIndexOf(".")).toLowerCase();
  if (!value.startsWith("/") || !(ext in IMAGE_TYPES || ext === ".pdf" || isVideoFile(value))) return new Response("Nicht gefunden", { status: 404 });
  const ws = await getWorkspace();
  try {
    // Only inside public/: safeJoin rejects paths that climb out of it.
    const file = safeJoin(path.join(ws.dir, "public"), `.${decodeURIComponent(value.split(/[?#]/)[0])}`);
    return await fileResponse(request, file, {
      "Content-Type": mimeOf(value),
      "Cache-Control": "private, no-cache",
      // SVGs from the repository: show them, never run their scripts.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    });
  } catch {
    return new Response("Nicht gefunden", { status: 404 });
  }
}
