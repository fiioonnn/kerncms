import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { prepareChatImages } from "../src/server/assistant/images";

test("chat images are normalized for vision and stored as small previews", async () => {
  const png = await sharp({ create: { width: 2000, height: 800, channels: 4, background: "transparent" } }).png().toBuffer();
  const file = new File([new Uint8Array(png)], "screenshot.png", { type: "image/png" });
  const { images, previews } = await prepareChatImages([file, file]);
  assert.equal(images.length, 2);
  const meta = await sharp(Buffer.from(images[0], "base64")).metadata();
  assert.equal(meta.format, "jpeg");
  assert.equal(meta.width, 1800);
  assert.match(previews[0], /^data:image\/webp;base64,/);
  assert.equal((await sharp(Buffer.from(previews[0].split(",")[1], "base64")).metadata()).width, 240);
  await assert.rejects(prepareChatImages(Array(5).fill(file)));
  await assert.rejects(prepareChatImages([new File(["invalid"], "bad.png")]));
  await assert.rejects(prepareChatImages([new File([new Uint8Array(10485761)], "large.png")]));
});
