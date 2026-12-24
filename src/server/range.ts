import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";

/** One byte range from a Range header ("bytes=0-99", "bytes=500-", "bytes=-200"); null = send everything. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | "invalid" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start > end || start >= size ? "invalid" : { start, end };
}

/** Sends a file from disk. Browsers need byte ranges to seek in videos; Safari does not play them at all without. */
export async function fileResponse(request: Request, file: string, headers: Record<string, string>) {
  const info = await stat(file);
  if (!info.isFile()) throw new Error("Keine Datei.");
  const range = parseRange(request.headers.get("range"), info.size);
  if (range === "invalid") return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
  const { start, end } = range ?? { start: 0, end: info.size - 1 };
  const body = info.size ? (Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream<Uint8Array>) : null;
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      ...headers,
      "Accept-Ranges": "bytes",
      "Content-Length": String(end - start + 1),
      ...(range && { "Content-Range": `bytes ${start}-${end}/${info.size}` }),
    },
  });
}
