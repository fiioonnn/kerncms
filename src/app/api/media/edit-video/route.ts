import path from "node:path";
import { revalidatePath } from "next/cache";
import { commit, withSiteLock } from "@/server/git";
import { renderVideoEdit, saveVideoEdit } from "@/server/media";
import { getWorkspace } from "@/server/sites";
import type { VideoEdit } from "@/server/video";

/**
 * Renders and saves a video edit. Encoding can take minutes, so the response streams one JSON object per
 * line: { progress } while it runs, then { ok: true, name } or { ok: false, error }. Aborting the request cancels it.
 */
export async function POST(request: Request) {
  const ws = await getWorkspace("media.edit");
  const { name, edit } = (await request.json()) as { name?: unknown; edit?: VideoEdit };
  const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status });
  const expected = request.headers.get("x-kern-site");
  if (expected && expected !== ws.site.id) return fail("Website gewechselt. Bitte lade die Seite neu.", 409);
  if (typeof name !== "string" || typeof edit !== "object" || edit === null) return fail("Ungültige Anfrage.", 400);
  const copy = edit.saveAs === "copy";
  if (copy && !ws.permissions.includes("media.upload")) return fail("Dafür fehlt dir die Berechtigung.", 403);

  const encoder = new TextEncoder();
  const cancelled = new AbortController();
  const signal = AbortSignal.any([request.signal, cancelled.signal]);
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: object) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      try {
        const rendered = await renderVideoEdit(ws.site.id, ws.dir, ws.config, name, edit, { signal, onProgress: (progress) => emit({ progress }) });
        const saved = await withSiteLock(ws.site.id, async () => {
          signal.throwIfAborted();
          const result = await saveVideoEdit(ws.site.id, ws.user.id, ws.dir, ws.config, name, rendered, copy);
          if (result.location === "repo") {
            await commit(ws.dir, `Video „${result.name}“ bearbeitet`, { name: ws.user.name, email: ws.user.email }, [
              path.posix.join(ws.config.media.dir, result.name),
            ]);
          }
          return result;
        });
        try {
          revalidatePath("/", "layout");
        } catch {
          // The response is already streaming; the client refreshes itself.
        }
        emit({ ok: true, name: saved.name });
      } catch (error) {
        if (!signal.aborted) console.error("[kern] video", error);
        emit({ ok: false, error: (error as Error).message });
      }
      if (!signal.aborted) controller.close();
    },
    cancel() {
      cancelled.abort();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}
