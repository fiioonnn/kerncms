import "server-only";
import { collectionColors, collectionIcons, type FolderAppearance } from "@/lib/collection-appearance";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { and, eq, inArray, like, ne, or } from "drizzle-orm";
import sharp from "sharp";
import { db } from "@/db";
import { media, mediaFolders, type MediaLocation, trash } from "@/db/schema";
import type { KernConfig, MediaItem } from "@/lib/kern-types";
import { isVideoFile } from "@/lib/media-types";
import { S3_BUCKET, s3 } from "@/lib/s3";
import { type ChangeSet, safeJoin, slugify, statusOf } from "./content";
import { type Grading, gradingFactors } from "./grading";
import { cancelCleanup, scheduleCleanup, siteStorageConfig, storeFor } from "./storage";
import { movToMp4, probeVideo, probeVideoBuffer, renderVideo, type VideoEdit } from "./video";

export const IMAGE_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};
const FILE_TYPES: Record<string, string> = { ...IMAGE_TYPES, ".pdf": "application/pdf", ".mp4": "video/mp4", ".webm": "video/webm" };
const MAX_UPLOAD = 20 * 1024 * 1024;
/** GitHub rejects larger files. next.config.ts (proxyClientMaxBodySize) must allow a bit more than this. */
const MAX_VIDEO = 100 * 1024 * 1024;

export function mimeOf(name: string) {
  return FILE_TYPES[path.extname(name).toLowerCase()] ?? "application/octet-stream";
}

/** Value written into content for a media file, e.g. public/media/x.jpg → /media/x.jpg. */
export function mediaValue(config: KernConfig, name: string) {
  const dir = config.media.dir.replace(/^public\/?/, "").replace(/\/+$/, "");
  return `/${dir ? `${dir}/` : ""}${name}`;
}

/** Media file name from a stored value (/media/x.jpg → x.jpg), or null if it is not a media path. */
export function mediaNameFromValue(config: KernConfig, value: string) {
  const prefix = mediaValue(config, "");
  return value.startsWith(prefix) ? value.slice(prefix.length) : null;
}

const dimensionCache = new Map<string, { key: string; width: number | null; height: number | null }>();

async function dimensions(file: string, key: string) {
  const cached = dimensionCache.get(file);
  if (cached?.key === key) return cached;
  let width: number | null = null;
  let height: number | null = null;
  try {
    const meta = isVideoFile(file) ? await probeVideo(file) : await sharp(file).metadata();
    width = meta.width ?? null;
    height = meta.height ?? null;
  } catch {
    // not an image sharp can read, or a video without ffprobe installed
  }
  const entry = { key, width, height };
  dimensionCache.set(file, entry);
  return entry;
}

export async function contentCorpus(dir: string, config: KernConfig) {
  const roots = new Set([config.pages.path, ...config.collections.map((c) => c.path), ...config.globals.map((g) => path.posix.dirname(g.path))]);
  const files: { rel: string; text: string }[] = [];
  for (const root of roots) {
    const folder = safeJoin(dir, root);
    if (!existsSync(folder)) continue;
    for (const file of await readdir(folder)) {
      if (!/\.(json|md|mdx)$/.test(file)) continue;
      files.push({ rel: path.posix.join(root, file), text: await readFile(path.join(folder, file), "utf8") });
    }
  }
  return files;
}

/** Every file below a folder as a "/"-separated path, subfolders included (hidden folders and node_modules are skipped). */
async function walkMedia(folder: string, prefix = ""): Promise<string[]> {
  if (!existsSync(folder)) return [];
  const out: string[] = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    if (entry.isDirectory()) out.push(...(await walkMedia(path.join(folder, entry.name), `${prefix}${entry.name}/`)));
    else out.push(`${prefix}${entry.name}`);
  }
  return out;
}

/** True if any content file mentions the URL, as written or percent-encoded. */
function mentions(corpus: { text: string }[], url: string) {
  let plain = url;
  try {
    plain = decodeURI(url);
  } catch {}
  return corpus.some((c) => c.text.includes(url) || c.text.includes(plain));
}

/**
 * Files of the site's own bucket that its content already uses but that were never uploaded through kerncms
 * (so they have no row yet) get one. A bucket can be shared between sites, so nothing is taken over just
 * because it sits there: a file must be referenced by this site's own content.
 * Failure is not fatal: the library then shows what it already knows.
 */
async function importBucketFiles(siteId: string, corpus: { text: string }[]) {
  try {
    if (!(await siteStorageConfig(siteId))) return;
    const store = (await storeFor(siteId, "s3"))!;
    const rows = await db.select().from(media).where(eq(media.siteId, siteId));
    // Undo earlier over-eager imports: untouched, unreferenced rows that only carry a bucket listing's data.
    const stray = rows.filter(
      (r) =>
        r.location === "s3" &&
        r.url &&
        !r.uploadedBy &&
        r.width === null &&
        r.height === null &&
        !r.alt &&
        !r.caption &&
        !r.folder &&
        !r.tags.length &&
        !mentions(corpus, r.url),
    );
    if (stray.length) {
      await db.delete(media).where(and(eq(media.siteId, siteId), inArray(media.name, stray.map((r) => r.name))));
    }
    const known = new Set(rows.map((r) => r.name));
    const fresh = (await store.list()).filter(
      (o) => !known.has(o.name) && FILE_TYPES[path.extname(o.name).toLowerCase()] && mentions(corpus, store.url(o.name)),
    );
    if (!fresh.length) return;
    await db
      .insert(media)
      .values(fresh.map((o) => ({ siteId, name: o.name, location: "s3" as const, url: store.url(o.name), size: o.size, updatedAt: o.modified })))
      .onConflictDoNothing();
  } catch (error) {
    console.warn("[kern] Bucket konnte nicht gelesen werden:", (error as Error).message);
  }
}

export async function listMedia(siteId: string, dir: string, config: KernConfig, changes: ChangeSet): Promise<MediaItem[]> {
  const folder = safeJoin(dir, config.media.dir);
  const corpus = await contentCorpus(dir, config);
  await importBucketFiles(siteId, corpus);
  const [names, metaRows] = await Promise.all([walkMedia(folder), db.select().from(media).where(eq(media.siteId, siteId))]);
  const metaByName = new Map(metaRows.map((row) => [row.name, row]));
  const usedIn = (value: string) => {
    // Content may hold a URL with spaces as typed, or percent-encoded.
    let plain = value;
    try {
      plain = decodeURI(value);
    } catch {}
    return corpus.filter((c) => c.text.includes(value) || c.text.includes(plain)).map((c) => c.rel);
  };
  const repoItems = await Promise.all(
    names
      .filter((name) => FILE_TYPES[path.extname(name).toLowerCase()])
      .map(async (name): Promise<MediaItem> => {
        const file = path.join(folder, name);
        const info = await stat(file);
        const dims = await dimensions(file, `${info.mtimeMs}-${info.size}`);
        const meta = metaByName.get(name);
        const value = mediaValue(config, name);
        const rel = path.posix.join(config.media.dir, name);
        return {
          name,
          src: `/api/media/${name.split("/").map(encodeURIComponent).join("/")}?v=${Math.round(info.mtimeMs)}`,
          value,
          location: "repo",
          size: info.size,
          width: dims.width,
          height: dims.height,
          type: mimeOf(name),
          alt: meta?.alt ?? "",
          caption: meta?.caption ?? "",
          focusX: meta?.focusX ?? 50,
          focusY: meta?.focusY ?? 50,
          tags: meta?.tags ?? [],
          folder: meta?.folder ?? "",
          usedIn: usedIn(value),
          status: statusOf(changes, rel),
          updatedAt: info.mtime.toISOString(),
        };
      }),
  );
  const remoteItems = metaRows
    .filter((row) => row.location !== "repo" && row.url)
    .map(
      (row): MediaItem => ({
        name: row.name,
        src: `${row.url}?v=${row.updatedAt.getTime()}`,
        value: row.url!,
        location: row.location,
        size: row.size ?? 0,
        width: row.width,
        height: row.height,
        type: mimeOf(row.name),
        alt: row.alt,
        caption: row.caption,
        focusX: row.focusX,
        focusY: row.focusY,
        tags: row.tags,
        folder: row.folder,
        usedIn: usedIn(row.url!),
        status: "live",
        updatedAt: row.updatedAt.toISOString(),
      }),
    );
  return [...repoItems, ...remoteItems].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function mediaPath(dir: string, config: KernConfig, name: string) {
  // Names are paths below the media folder ("team/anna.jpg"); no empty, hidden or parent segments.
  if (!name || name.includes("\\") || name.split("/").some((part) => !part || part.startsWith("."))) throw new Error("Ungültiger Dateiname.");
  return safeJoin(dir, path.posix.join(config.media.dir, name));
}

function cleanFileName(original: string) {
  const ext = path.extname(original).toLowerCase().replace(".jpeg", ".jpg");
  const base = slugify(path.basename(original, path.extname(original))) || "datei";
  return { base, ext };
}

export async function uniqueMediaName(siteId: string, dir: string, config: KernConfig, original: string) {
  const { base, ext } = cleanFileName(original);
  const subdir = path.posix.dirname(original.replace(/\\/g, "/"));
  const prefix = subdir === "." ? "" : `${subdir}/`;
  const remote = new Set(
    (await db.select({ name: media.name }).from(media).where(and(eq(media.siteId, siteId), ne(media.location, "repo")))).map((r) => r.name),
  );
  let name = prefix + base + ext;
  for (let i = 2; existsSync(mediaPath(dir, config, name)) || remote.has(name); i++) name = `${prefix}${base}-${i}${ext}`;
  return name;
}

/** Where a file currently lives, or null if it does not exist. */
export async function locateMedia(siteId: string, dir: string, config: KernConfig, name: string) {
  const [row] = await db.select().from(media).where(and(eq(media.siteId, siteId), eq(media.name, name)));
  if (row && row.location !== "repo") return { location: row.location, row };
  if (existsSync(mediaPath(dir, config, name))) return { location: "repo" as const, row: row ?? null };
  return null;
}

export async function readMedia(siteId: string, dir: string, config: KernConfig, name: string) {
  const found = await locateMedia(siteId, dir, config, name);
  if (!found) throw new Error(`„${name}“ gibt es nicht mehr.`);
  if (found.location === "repo") return { location: found.location, body: await readFile(mediaPath(dir, config, name)), row: found.row };
  const store = (await storeFor(siteId, found.location))!;
  return { location: found.location, body: await store.get(name), row: found.row };
}

async function pictureSize(name: string, body: Buffer) {
  try {
    const meta = isVideoFile(name) ? await probeVideoBuffer(body, path.extname(name).toLowerCase()) : await sharp(body).metadata();
    return { width: meta.width ?? null, height: meta.height ?? null };
  } catch {
    return { width: null, height: null };
  }
}

/**
 * Writes a file to a location and returns the value to store in content.
 * Repo files still need a commit; remote files are live immediately.
 */
export async function writeMedia(siteId: string, dir: string, config: KernConfig, location: MediaLocation, name: string, body: Buffer) {
  if (location === "repo") {
    const target = mediaPath(dir, config, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
    await db
      .insert(media)
      .values({ siteId, name })
      .onConflictDoUpdate({ target: [media.siteId, media.name], set: { location: "repo", url: null, size: null, width: null, height: null, updatedAt: new Date() } });
    return mediaValue(config, name);
  }
  const store = (await storeFor(siteId, location))!;
  await store.put(name, body, mimeOf(name));
  await cancelCleanup(siteId, location, store.key(name));
  const url = store.url(name);
  const values = { location, url, size: body.length, ...(await pictureSize(name, body)), updatedAt: new Date() };
  await db
    .insert(media)
    .values({ siteId, name, ...values })
    .onConflictDoUpdate({ target: [media.siteId, media.name], set: values });
  return url;
}

/** Keeps a copy of every uploaded original in S3. Failure is not fatal: git is the source of truth. */
async function backupToS3(siteId: string, name: string, body: Buffer) {
  try {
    await s3.send(
      new PutObjectCommand({ Bucket: S3_BUCKET, Key: `sites/${siteId}/media/${Date.now()}-${name}`, Body: body, ContentType: mimeOf(name) }),
    );
    return true;
  } catch (error) {
    console.warn("[kern] S3-Sicherung fehlgeschlagen:", (error as Error).message);
    return false;
  }
}

/** Converts formats that websites cannot show. Slow for long videos, so call it before taking the site lock. */
export async function prepareUpload(file: File) {
  if (path.extname(file.name).toLowerCase() !== ".mov") return file;
  if (file.size > MAX_VIDEO) throw new Error(`„${file.name}“ ist größer als ${MAX_VIDEO / 1024 / 1024} MB.`);
  const body = await movToMp4(Buffer.from(await file.arrayBuffer()));
  return new File([new Uint8Array(body)], file.name.replace(/\.mov$/i, ".mp4"), { type: "video/mp4" });
}

export async function saveUpload(
  site: { id: string; mediaStorage: MediaLocation },
  userId: string,
  dir: string,
  config: KernConfig,
  file: File,
) {
  const ext = path.extname(file.name).toLowerCase();
  const limit = isVideoFile(file.name) ? MAX_VIDEO : MAX_UPLOAD;
  if (file.size > limit) throw new Error(`„${file.name}“ ist größer als ${limit / 1024 / 1024} MB.`);
  if (!FILE_TYPES[ext]) throw new Error(`Dateien vom Typ ${ext || "ohne Endung"} werden nicht unterstützt.`);
  const name = await uniqueMediaName(site.id, dir, config, file.name);
  let body: Buffer = Buffer.from(await file.arrayBuffer());
  // Rotate according to EXIF and drop metadata such as GPS position.
  if ([".jpg", ".jpeg", ".png", ".webp"].includes(ext)) body = await sharp(body).rotate().toBuffer();
  const value = await writeMedia(site.id, dir, config, site.mediaStorage, name, body);
  await db.update(media).set({ uploadedBy: userId }).where(and(eq(media.siteId, site.id), eq(media.name, name)));
  if (site.mediaStorage === "repo") void backupToS3(site.id, name, body);
  return { name, value, location: site.mediaStorage };
}

export type MediaMetaInput = { alt?: string; caption?: string; focusX?: number; focusY?: number; tags?: string[] };

export async function updateMediaMeta(siteId: string, name: string, input: MediaMetaInput) {
  const values = {
    ...(input.alt !== undefined && { alt: input.alt.trim() }),
    ...(input.caption !== undefined && { caption: input.caption.trim() }),
    ...(input.focusX !== undefined && { focusX: Math.round(Math.min(100, Math.max(0, input.focusX))) }),
    ...(input.focusY !== undefined && { focusY: Math.round(Math.min(100, Math.max(0, input.focusY))) }),
    ...(input.tags !== undefined && { tags: input.tags }),
    updatedAt: new Date(),
  };
  await db
    .insert(media)
    .values({ siteId, name, ...values })
    .onConflictDoUpdate({ target: [media.siteId, media.name], set: values });
}

export type ImageEdit = Grading & {
  /** Crop rectangle in percent of the (rotated) image. */
  crop?: { left: number; top: number; width: number; height: number };
  rotate?: number;
  flipH?: boolean;
  flipV?: boolean;
  /** Max width in px. */
  width?: number;
  quality?: number;
  saveAs?: "replace" | "copy";
};

export async function editImage(siteId: string, userId: string, dir: string, config: KernConfig, name: string, edit: ImageEdit) {
  const ext = path.extname(name).toLowerCase();
  if (![".jpg", ".jpeg", ".png", ".webp", ".avif"].includes(ext)) throw new Error("Dieses Format kann nicht bearbeitet werden.");
  const source = await readMedia(siteId, dir, config, name);
  let image = sharp(source.body).rotate();
  if (edit.rotate) image = image.rotate(edit.rotate);
  if (edit.flipV) image = image.flip();
  if (edit.flipH) image = image.flop();
  // Materialize rotation so crop percentages refer to the visible image.
  let buffer = await image.toBuffer();
  const meta = await sharp(buffer).metadata();
  image = sharp(buffer);
  if (edit.crop && meta.width && meta.height) {
    const left = Math.round((edit.crop.left / 100) * meta.width);
    const top = Math.round((edit.crop.top / 100) * meta.height);
    const width = Math.max(1, Math.min(meta.width - left, Math.round((edit.crop.width / 100) * meta.width)));
    const height = Math.max(1, Math.min(meta.height - top, Math.round((edit.crop.height / 100) * meta.height)));
    image = image.extract({ left, top, width, height });
  }
  const { brightness, saturation, contrast, mono, warmth } = gradingFactors(edit);
  image = image.modulate({ brightness, saturation });
  if (contrast !== 1) image = image.linear(contrast, 128 * (1 - contrast));
  if (mono) image = image.grayscale();
  if (warmth) image = image.recomb([[1 + warmth * 0.15, 0, 0], [0, 1, 0], [0, 0, 1 - warmth * 0.15]]);
  if (edit.width) image = image.resize({ width: Math.round(edit.width), withoutEnlargement: true });
  const quality = edit.quality ?? 85;
  if (ext === ".png") image = image.png();
  else if (ext === ".webp") image = image.webp({ quality });
  else if (ext === ".avif") image = image.avif({ quality });
  else image = image.jpeg({ quality, mozjpeg: true });
  buffer = await image.toBuffer();
  return storeEdit(siteId, userId, dir, config, name, source, buffer, edit.saveAs === "copy");
}

/** The slow part of a video edit. Runs without the site lock, so others can keep saving meanwhile. */
export async function renderVideoEdit(
  siteId: string, dir: string, config: KernConfig, name: string, edit: VideoEdit, options: Parameters<typeof renderVideo>[3],
) {
  if (!isVideoFile(name)) throw new Error("Dieses Format kann nicht bearbeitet werden.");
  const { body } = await readMedia(siteId, dir, config, name);
  const rendered = await renderVideo(body, path.extname(name).toLowerCase(), edit, options);
  if (rendered.length > MAX_VIDEO) throw new Error("Das bearbeitete Video ist größer als 100 MB. Wähle unter „Ausgabe“ eine kleinere Breite oder Qualität.");
  return rendered;
}

/** Saves a rendered video. Call with the site lock held; repo files still need a commit. */
export async function saveVideoEdit(siteId: string, userId: string, dir: string, config: KernConfig, name: string, rendered: Buffer, copy: boolean) {
  const source = await locateMedia(siteId, dir, config, name);
  if (!source) throw new Error(`„${name}“ gibt es nicht mehr.`);
  return storeEdit(siteId, userId, dir, config, name, source, rendered, copy);
}

async function storeEdit(
  siteId: string, userId: string, dir: string, config: KernConfig, name: string,
  source: { location: MediaLocation; row: typeof media.$inferSelect | null }, buffer: Buffer, copy: boolean,
) {
  const targetName = copy ? await uniqueMediaName(siteId, dir, config, name.replace(/(\.\w+)$/, "-bearbeitet$1")) : name;
  await writeMedia(siteId, dir, config, source.location, targetName, buffer);
  if (targetName !== name) {
    const original = source.row;
    await db
      .update(media)
      .set({ uploadedBy: userId, alt: original?.alt ?? "", caption: original?.caption ?? "", tags: original?.tags ?? [] })
      .where(and(eq(media.siteId, siteId), eq(media.name, targetName)));
  }
  if (source.location === "repo") void backupToS3(siteId, targetName, buffer);
  return { name: targetName, location: source.location };
}

/** Copies a file next to the original ("bild-kopie.jpg"), with its alt text, caption, focus point and tags. */
export async function duplicateMedia(siteId: string, userId: string, dir: string, config: KernConfig, name: string) {
  const source = await readMedia(siteId, dir, config, name);
  const targetName = await uniqueMediaName(siteId, dir, config, name.replace(/(\.\w+)$/, "-kopie$1"));
  await writeMedia(siteId, dir, config, source.location, targetName, source.body);
  const original = source.row;
  await db
    .update(media)
    .set({
      uploadedBy: userId,
      alt: original?.alt ?? "",
      caption: original?.caption ?? "",
      tags: original?.tags ?? [],
      ...(original ? { focusX: original.focusX, focusY: original.focusY, folder: original.folder } : {}),
    })
    .where(and(eq(media.siteId, siteId), eq(media.name, targetName)));
  if (source.location === "repo") void backupToS3(siteId, targetName, source.body);
  return { name: targetName, location: source.location };
}

/** Moves a file to the trash. Returns its location (repo files still need a commit). */
export async function moveMediaToTrash(siteId: string, userId: string, dir: string, config: KernConfig, name: string) {
  const { location, body, row } = await readMedia(siteId, dir, config, name);
  await db.insert(trash).values({
    siteId,
    kind: "media",
    label: name,
    path: path.posix.join(config.media.dir, name),
    content: body.toString("base64"),
    binary: true,
    meta: { alt: row?.alt ?? "", caption: row?.caption ?? "", location },
    deletedBy: userId,
  });
  if (location === "repo") await rm(mediaPath(dir, config, name));
  else {
    // The live site may still show it until the next publish.
    const store = (await storeFor(siteId, location))!;
    await scheduleCleanup(siteId, location, store.key(name));
  }
  await db.delete(media).where(and(eq(media.siteId, siteId), eq(media.name, name)));
  return location;
}

/* ---------- Folders (CMS only: files keep their name and address) ---------- */

/** "  Team / Portraits/ " → "Team/Portraits". Throws for names that cannot be a folder. */
export function cleanFolder(input: string) {
  const parts = input
    .split("/")
    .map((p) => p.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  if (parts.some((p) => p === "." || p === ".." || p.length > 60)) throw new Error("Ungültiger Ordnername.");
  if (parts.length > 6) throw new Error("Höchstens 6 Ebenen.");
  return parts.join("/");
}

const parentsOf = (folder: string) => folder.split("/").map((_, i, all) => all.slice(0, i + 1).join("/"));

/** Every folder of a site: created ones plus those that hold files, with their parents. */
export async function listFolders(siteId: string) {
  const [created, used] = await Promise.all([
    db.select().from(mediaFolders).where(eq(mediaFolders.siteId, siteId)),
    db.selectDistinct({ path: media.folder }).from(media).where(and(eq(media.siteId, siteId), ne(media.folder, ""))),
  ]);
  const all = new Set<string>();
  for (const { path: p } of [...created, ...used]) for (const parent of parentsOf(p)) all.add(parent);
  const styles = new Map(created.map((f) => [f.path, f]));
  return [...all].sort((a, b) => a.localeCompare(b, "de")).map((path) => ({
    path, icon: styles.get(path)?.icon ?? "folder", color: styles.get(path)?.color ?? "Blau",
  }));
}

function checkedAppearance(style?: FolderAppearance) {
  if (!style) return undefined;
  if (typeof style.icon !== "string" || typeof style.color !== "string" ||
      !Object.hasOwn(collectionIcons, style.icon) || !Object.hasOwn(collectionColors, style.color)) {
    throw new Error("Unbekanntes Symbol oder ungültige Farbe.");
  }
  return { icon: style.icon, color: style.color };
}

export async function createFolder(siteId: string, folder: string, style?: FolderAppearance) {
  const clean = cleanFolder(folder);
  if (!clean) throw new Error("Bitte gib einen Namen ein.");
  await db.insert(mediaFolders).values({ siteId, path: clean, ...checkedAppearance(style) }).onConflictDoNothing();
  return clean;
}

/** Puts files into a folder ("" = top level). Files without a row yet get one. */
export async function moveToFolder(siteId: string, names: string[], folder: string) {
  const clean = cleanFolder(folder);
  for (const name of names) {
    await db
      .insert(media)
      .values({ siteId, name, folder: clean })
      .onConflictDoUpdate({ target: [media.siteId, media.name], set: { folder: clean } });
  }
  if (clean) await db.insert(mediaFolders).values({ siteId, path: clean }).onConflictDoNothing();
  return clean;
}

const inside = (column: typeof media.folder | typeof mediaFolders.path, folder: string) =>
  or(eq(column, folder), like(column, `${folder.replace(/[\\%_]/g, "\\$&")}/%`));

/** Renames or moves a folder with everything in it ("Team" → "Über uns/Team"). */
export async function renameFolder(siteId: string, from: string, to: string, style?: FolderAppearance) {
  const source = cleanFolder(from);
  const target = cleanFolder(to);
  if (!source || !target) throw new Error("Bitte gib einen Namen ein.");
  const appearance = checkedAppearance(style);
  if (target === source) {
    if (appearance) await db.insert(mediaFolders).values({ siteId, path: target, ...appearance })
      .onConflictDoUpdate({ target: [mediaFolders.siteId, mediaFolders.path], set: appearance });
    return target;
  }
  if (target.startsWith(`${source}/`)) throw new Error("Ein Ordner kann nicht in sich selbst liegen.");
  const swap = (p: string) => target + p.slice(source.length);
  await db.transaction(async (tx) => {
    const files = await tx.select({ name: media.name, folder: media.folder }).from(media).where(and(eq(media.siteId, siteId), inside(media.folder, source)));
    for (const f of files) await tx.update(media).set({ folder: swap(f.folder) }).where(and(eq(media.siteId, siteId), eq(media.name, f.name)));
    const folders = await tx.select().from(mediaFolders).where(and(eq(mediaFolders.siteId, siteId), inside(mediaFolders.path, source)));
    if (folders.length) {
      await tx.delete(mediaFolders).where(and(eq(mediaFolders.siteId, siteId), inArray(mediaFolders.path, folders.map((f) => f.path))));
    }
    const root = folders.find((f) => f.path === source);
    await tx.insert(mediaFolders).values({ ...root, siteId, path: target, ...appearance });
    const children = folders.filter((f) => f.path !== source).map((f) => ({ ...f, path: swap(f.path) }));
    if (children.length) await tx.insert(mediaFolders).values(children);
  });
  return target;
}

/** Removes a folder; its files and subfolders move up one level. */
export async function deleteFolder(siteId: string, folder: string) {
  const source = cleanFolder(folder);
  if (!source) return;
  const parent = source.split("/").slice(0, -1).join("/");
  const lift = (p: string) => [parent, p.slice(source.length + 1)].filter(Boolean).join("/");
  await db.transaction(async (tx) => {
    const files = await tx.select({ name: media.name, folder: media.folder }).from(media).where(and(eq(media.siteId, siteId), inside(media.folder, source)));
    for (const f of files) {
      const next = f.folder === source ? parent : lift(f.folder);
      await tx.update(media).set({ folder: next }).where(and(eq(media.siteId, siteId), eq(media.name, f.name)));
    }
    const folders = await tx.select().from(mediaFolders).where(and(eq(mediaFolders.siteId, siteId), inside(mediaFolders.path, source)));
    if (folders.length) {
      await tx.delete(mediaFolders).where(and(eq(mediaFolders.siteId, siteId), inArray(mediaFolders.path, folders.map((f) => f.path))));
    }
    const kept = folders.filter((f) => f.path !== source).map((f) => ({ ...f, path: lift(f.path) }));
    if (kept.length) await tx.insert(mediaFolders).values(kept).onConflictDoNothing();
  });
}
