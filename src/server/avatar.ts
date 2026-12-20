import "server-only";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { DATA_DIR } from "./git";

const dir = path.join(DATA_DIR, "avatars");
const fileFor = (id: string) => path.join(dir, createHash("sha256").update(id).digest("hex") + ".webp");

export async function avatarUrl(id: string) {
  try {
    return "data:image/webp;base64," + await readFile(fileFor(id), "base64");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function saveAvatar(id: string, file: File | null) {
  if (file === null) return rm(fileFor(id), { force: true });
  if (!(file instanceof File) || !file.size || file.size > 3 * 1024 * 1024) throw new Error("Bitte ein Bild bis 3 MB auswählen.");
  const input = Buffer.from(await file.arrayBuffer());
  const magic = input.toString("hex", 0, 4);
  if (!(magic.startsWith("ffd8ff") || magic === "89504e47" || (magic === "52494646" && input.toString("ascii", 8, 12) === "WEBP"))) {
    throw new Error("Bitte ein JPEG-, PNG- oder WebP-Bild auswählen.");
  }
  const bytes = await sharp(input, { limitInputPixels: 25000000 }).rotate().resize(192, 192).webp({ quality: 85 }).toBuffer()
    .catch(() => { throw new Error("Bild ungültig oder größer als 25 Megapixel."); });
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const temp = path.join(dir, randomUUID());
  try {
    await writeFile(temp, bytes, { flag: "wx", mode: 0o600 });
    await rename(temp, fileFor(id));
  } finally {
    await rm(temp, { force: true });
  }
}
