import "server-only";
import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { compareFields, type Comparison } from "@/lib/content-comparison";
import { mayReadSiteFile } from "@/lib/permissions";
import { parseMarkdown, safeJoin } from "./content";
import { draftChanges, git, gitShowBuffer, uncommittedFiles } from "./git";
import type { Workspace } from "./sites";

const imageFile = /\.(png|jpe?g|webp|avif|gif)$/i;
const unavailable = "Diese Änderung ist nicht mehr verfügbar. Öffne die Liste erneut.";

async function thumbnail(data: Buffer | null) {
  if (!data) return null;
  const image = await sharp(data).rotate().resize(800, 600, { fit: "inside", withoutEnlargement: true }).webp().toBuffer();
  return "data:image/webp;base64," + image.toString("base64");
}

function parseContent(file: string, data: Buffer | null) {
  if (!data) return undefined;
  const text = data.toString("utf8");
  if (file.endsWith(".json")) return JSON.parse(text);
  if (file.endsWith(".md")) {
    const { data: fields, body } = parseMarkdown(text);
    return { ...fields, body };
  }
  return text;
}

/** Compare what is live with the current draft, including edits made since the last save. */
export async function pendingComparison(ws: Workspace, file: string): Promise<Comparison[]> {
  if (!mayReadSiteFile(ws, file)) throw new Error(unavailable);
  const { dir, site } = ws;
  const [unsaved, unpublished] = await Promise.all([uncommittedFiles(dir), draftChanges(dir, site.branch)]);
  const change = unpublished.find((entry) => entry.file === file);
  if (!change && !unsaved.includes(file)) throw new Error(unavailable);

  const original = change?.status === "R" ? change.original : file;
  if (!original || !mayReadSiteFile(ws, original)) throw new Error(unavailable);

  const full = safeJoin(dir, file);
  const [entry, info, root] = await Promise.all([
    git(dir, ["--literal-pathspecs", "ls-tree", "-l", site.branch, "--", original]),
    lstat(full).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    }),
    realpath(dir),
  ]);
  if (info && (!info.isFile() || path.relative(root, await realpath(full)) !== file)) throw new Error(unavailable);
  const blob = /^100(?:644|755) blob ([a-f0-9]+)\s+(\d+)\t/.exec(entry);
  if (entry && !blob) throw new Error(unavailable);
  const images = imageFile.test(file);
  const limit = images ? 20 * 1024 * 1024 : 512 * 1024;
  if (Math.max(Number(blob?.[2] ?? 0), info?.size ?? 0) > limit) throw new Error("Die Datei ist zu groß für die Vorschau.");
  const [before, after] = await Promise.all([blob ? gitShowBuffer(dir, blob[1]) : null, info ? readFile(full) : null]);
  const changes: Comparison[] = [];
  if (file !== original) changes.push({ field: "Dateiname", before: original, after: file });
  if (before && after && before.equals(after)) return changes;
  if (images) {
    const [oldImage, newImage] = await Promise.all([thumbnail(before), thumbnail(after)]);
    changes.push({ field: "Bild", before: oldImage, after: newImage, image: true });
  } else if (before?.includes(0) || after?.includes(0)) {
    const size = (data: Buffer | null) => data ? data.length.toLocaleString("de-DE") + " Bytes" : null;
    changes.push({ field: "Dateigröße · Keine Inhaltsvorschau verfügbar", before: size(before), after: size(after) });
  } else {
    try {
      changes.push(...compareFields(ws.config, file, parseContent(original, before), parseContent(file, after)));
    } catch {
      changes.push({ field: "Inhalt", before: before?.toString("utf8") ?? null, after: after?.toString("utf8") ?? null });
    }
  }
  return changes;
}
