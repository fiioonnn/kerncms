import sharp from "sharp";
import { MAX_CHAT_IMAGES, MAX_CHAT_BYTES } from "@/lib/assistant";

export async function prepareChatImages(files: FormDataEntryValue[]) {
  const images: string[] = [];
  const previews: string[] = [];
  let total = 0;
  if (files.length > MAX_CHAT_IMAGES) throw Error("Zu viele Bilder.");
  for (const file of files) {
    if (!(file instanceof File) || !file.size || (total += file.size) > MAX_CHAT_BYTES) throw Error("Ungültige Bildgröße.");
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 25000000 });
    const { format } = await image.metadata();
    if (!["png", "jpeg", "webp", "gif"].includes(format)) throw Error("Ungültiges Bildformat.");
    const jpeg = await image.rotate().resize(1800, 1800, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "white" }).jpeg({ quality: 90 }).toBuffer();
    images.push(jpeg.toString("base64"));
    const thumb = await sharp(jpeg).resize(240, 240, { fit: "inside", withoutEnlargement: true }).webp().toBuffer();
    previews.push("data:image/webp;base64," + thumb.toString("base64"));
  }
  return { images, previews };
}
