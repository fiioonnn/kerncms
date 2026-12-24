import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseRange } from "../src/server/range";
import { movToMp4, probeVideoBuffer, renderVideo, videoFilters } from "../src/server/video";

const skip = spawnSync("ffmpeg", ["-version"]).status === 0 ? false : "ffmpeg is not installed";

/** Two seconds of a coloured picture with a tone. */
function sample(ext: string, args: string[] = []) {
  const dir = mkdtempSync(path.join(tmpdir(), "kern-video-test-"));
  try {
    const file = path.join(dir, `sample${ext}`);
    execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=0xC08040:s=320x180:r=25:d=2", "-f", "lavfi", "-i", "sine=d=2", "-shortest", "-pix_fmt", "yuv420p", ...args, file]);
    return readFileSync(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** RGB of the first pixel. */
function pixel(body: Buffer) {
  const dir = mkdtempSync(path.join(tmpdir(), "kern-video-test-"));
  try {
    const file = path.join(dir, "x.mp4");
    execFileSync("dd", [`of=${file}`, "status=none"], { input: body });
    return [...execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e8 }).subarray(0, 3)];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("byte ranges", () => {
  assert.equal(parseRange(null, 100), null);
  assert.equal(parseRange("bytes=0-1,5-6", 100), null);
  assert.deepEqual(parseRange("bytes=0-", 100), { start: 0, end: 99 });
  assert.deepEqual(parseRange("bytes=10-500", 100), { start: 10, end: 99 });
  assert.deepEqual(parseRange("bytes=-20", 100), { start: 80, end: 99 });
  assert.equal(parseRange("bytes=100-", 100), "invalid");
  assert.equal(parseRange("bytes=0-", 0), "invalid");
});

test("video filters accept only numbers from the browser", () => {
  const evil = "1,movie=/etc/passwd" as unknown as number;
  assert.deepEqual(videoFilters({ rotate: evil, brightness: evil, saturation: Number.NaN }, { colorSpace: null }), []);
  assert.ok(!videoFilters({ width: evil, crop: { left: evil, top: 0, width: 50, height: 50 } }, { colorSpace: null }).join().includes("movie"));
});

test("trims, turns and scales a video and drops its sound", { skip }, async () => {
  const progress: number[] = [];
  const out = await renderVideo(sample(".mp4"), ".mp4", { start: 0.5, end: 1.5, rotate: 90, width: 90, muted: true }, { onProgress: (p) => progress.push(p) });
  const info = await probeVideoBuffer(out, ".mp4");
  assert.deepEqual([info.width, info.height, info.audio], [90, 160, false]);
  assert.ok(Math.abs(info.duration - 1) < 0.1);
  assert.ok(progress.length > 0);
});

test("crops to the marked part, also in WebM", { skip }, async () => {
  const out = await renderVideo(sample(".webm"), ".webm", { crop: { left: 25, top: 0, width: 50, height: 100 } });
  const info = await probeVideoBuffer(out, ".webm");
  assert.deepEqual([info.width, info.height, info.audio], [160, 180, true]);
});

test("colour changes match the preview and do not shift other colours", { skip }, async () => {
  for (const tags of [[], ["-vf", "scale=out_color_matrix=bt709", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]]) {
    const source = sample(".mp4", tags);
    const [r, g, b] = pixel(source);
    const near = (actual: number[], expected: number[]) =>
      assert.ok(actual.every((v, i) => Math.abs(v - expected[i]) <= 5), `${tags.length ? "bt709" : "untagged"}: ${actual} statt ${expected}`);
    near(pixel(await renderVideo(source, ".mp4", { width: 320 })), [r, g, b]);
    near(pixel(await renderVideo(source, ".mp4", { brightness: -50 })), [r / 2, g / 2, b / 2]);
    near(pixel(await renderVideo(source, ".mp4", { warmth: 100 })), [Math.min(255, r * 1.15), g, b * 0.85]);
  }
});

test("a sound-only change keeps the picture as it is", { skip }, async () => {
  const source = sample(".mp4");
  const info = await probeVideoBuffer(await renderVideo(source, ".mp4", { muted: true }), ".mp4");
  assert.deepEqual([info.width, info.height, info.audio], [320, 180, false]);
});

test("camera recordings become MP4", { skip }, async () => {
  const info = await probeVideoBuffer(await movToMp4(sample(".mov")), ".mp4");
  assert.deepEqual([info.width, info.height, info.audio], [320, 180, true]);
});

test("cancelling and files that are not videos", { skip }, async () => {
  await assert.rejects(renderVideo(Buffer.from("#EXTM3U\nfile:///etc/passwd"), ".mp4", {}));
  await assert.rejects(renderVideo(sample(".mp4"), ".mp4", { width: 200 }, { signal: AbortSignal.abort() }));
});
