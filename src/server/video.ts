import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { type Grading, gradingFactors } from "./grading";

/*
 * Video processing with ffmpeg, the counterpart to sharp for images. ffmpeg and ffprobe must be
 * installed on the server (the Docker image brings them).
 */

export type VideoEdit = Grading & {
  /** Crop rectangle in percent of the (rotated) picture. */
  crop?: { left: number; top: number; width: number; height: number };
  /** Clockwise quarter turns: 0, 90, 180, 270. */
  rotate?: number;
  flipH?: boolean;
  flipV?: boolean;
  /** Kept part in seconds. */
  start?: number;
  end?: number;
  muted?: boolean;
  /** Percent, 100 = unchanged. */
  volume?: number;
  /** Max width in px. */
  width?: number;
  /** 40..100 */
  quality?: number;
  saveAs?: "replace" | "copy";
};

export type VideoInfo = { width: number | null; height: number | null; duration: number; audio: boolean; colorSpace: string | null };

const MAX_RUNTIME = 20 * 60 * 1000;

function exec(command: "ffmpeg" | "ffprobe", args: string[], { signal, onOutput }: { signal?: AbortSignal; onOutput?: (text: string) => void } = {}) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], signal, timeout: MAX_RUNTIME, killSignal: "SIGKILL" });
    let out = "";
    let err = "";
    child.stdout.on("data", (data: Buffer) => {
      if (onOutput) onOutput(data.toString());
      else out += data;
    });
    child.stderr.on("data", (data: Buffer) => { err = (err + data).slice(-4000); });
    child.on("error", (error: NodeJS.ErrnoException) => {
      reject(error.code === "ENOENT" ? new Error("Auf dem Server fehlt ffmpeg. Ohne ffmpeg lassen sich Videos nicht bearbeiten.") : error);
    });
    child.on("close", (code) => {
      if (code === 0) return resolve(out);
      if (!signal?.aborted) console.error(`[kern] ${command} (${code})`, err);
      reject(new Error("Das Video konnte nicht verarbeitet werden."));
    });
  });
}

/** The container is fixed by the file name and only local files are opened, so an upload cannot pose as a playlist pointing elsewhere. */
function inputArgs(file: string) {
  return ["-protocol_whitelist", "file", "-f", /\.webm$/i.test(file) ? "webm" : "mov", "-i", file];
}

export async function probeVideo(file: string): Promise<VideoInfo> {
  const json = await exec("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", ...inputArgs(file)]);
  const data = JSON.parse(json) as {
    format?: { duration?: string };
    streams?: { codec_type: string; width?: number; height?: number; duration?: string; color_space?: string; disposition?: { attached_pic?: number }; side_data_list?: { rotation?: number }[] }[];
  };
  const video = data.streams?.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  if (!video) throw new Error("Die Datei enthält kein Video.");
  // Phones store upright videos as landscape plus a rotation.
  const turned = Math.abs(video.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0) % 180 === 90;
  return {
    width: (turned ? video.height : video.width) ?? null,
    height: (turned ? video.width : video.height) ?? null,
    duration: Number(data.format?.duration ?? video.duration) || 0,
    audio: Boolean(data.streams?.some((s) => s.codec_type === "audio")),
    colorSpace: video.color_space ?? null,
  };
}

/** Runs `fn` with the video written to a private temporary folder. */
async function withTempFile<T>(body: Buffer, ext: string, fn: (file: string, dir: string) => Promise<T>) {
  const dir = await mkdtemp(path.join(tmpdir(), "kern-video-"));
  try {
    const file = path.join(dir, `input${ext}`);
    await writeFile(file, body);
    return await fn(file, dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function probeVideoBuffer(body: Buffer, ext: string) {
  return withTempFile(body, ext, probeVideo);
}

/** Values come from the browser and end up in ffmpeg's filter syntax: only finite numbers in range get through. */
function num(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/** Same order as the editor's live preview: rotate, flip, crop, scale, colours. Empty if the picture stays as it is. */
export function videoFilters(edit: VideoEdit, info: Pick<VideoInfo, "colorSpace">) {
  const filters: string[] = [];
  const turn = num(edit.rotate, 0, 270, 0);
  if (turn === 90) filters.push("transpose=clock");
  if (turn === 180) filters.push("hflip", "vflip");
  if (turn === 270) filters.push("transpose=cclock");
  if (edit.flipV === true) filters.push("vflip");
  if (edit.flipH === true) filters.push("hflip");
  if (edit.crop) {
    const left = num(edit.crop.left, 0, 99, 0) / 100;
    const top = num(edit.crop.top, 0, 99, 0) / 100;
    const width = Math.min(1 - left, num(edit.crop.width, 1, 100, 100) / 100);
    const height = Math.min(1 - top, num(edit.crop.height, 1, 100, 100) / 100);
    filters.push(`crop=iw*${width.toFixed(5)}:ih*${height.toFixed(5)}:iw*${left.toFixed(5)}:ih*${top.toFixed(5)}`);
  }
  if (edit.width) filters.push(`scale=w='min(${Math.round(num(edit.width, 16, 7680, 1920))},iw)':h=-2`);

  const g = gradingFactors({
    brightness: num(edit.brightness, -100, 100, 0),
    contrast: num(edit.contrast, -100, 100, 0),
    saturation: num(edit.saturation, -100, 100, 0),
    warmth: num(edit.warmth, -100, 100, 0),
    filter: edit.filter,
  });
  const saturation = g.mono ? 0 : g.saturation;
  if (saturation !== 1) filters.push(`hue=s=${saturation.toFixed(4)}`);
  if (g.brightness !== 1 || g.contrast !== 1 || g.warmth) {
    const channel = (gain: number) =>
      `'clip((clip(val*${g.brightness.toFixed(4)},0,255)-128)*${g.contrast.toFixed(4)}+128,0,255)*${gain.toFixed(4)}'`;
    filters.push("format=gbrp", `lutrgb=r=${channel(1 + g.warmth * 0.15)}:g=${channel(1)}:b=${channel(1 - g.warmth * 0.15)}`);
    // Back with the matrix of the source, otherwise the colours shift.
    if (info.colorSpace === "bt709") filters.push("scale=out_color_matrix=bt709:out_range=tv");
  }
  return filters;
}

/** Applies the edit and returns the new file in the same format. Reports progress from 0 to 1. */
export function renderVideo(
  body: Buffer,
  ext: string,
  edit: VideoEdit,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (progress: number) => void } = {},
) {
  return withTempFile(body, ext, async (file, dir) => {
    const info = await probeVideo(file);
    const webm = ext === ".webm";
    const start = num(edit.start, 0, info.duration, 0);
    const end = num(edit.end, 0, info.duration, info.duration);
    if (end - start < 0.1) throw new Error("Der gewählte Ausschnitt ist zu kurz.");
    const trimmed = start > 0.01 || end < info.duration - 0.01;
    const filters = videoFilters(edit, info);
    const volume = num(edit.volume, 0, 200, 100) / 100;
    const muted = edit.muted === true || volume === 0;
    // Only the sound changes: keep the picture untouched instead of compressing it again.
    const copyVideo = !filters.length && !trimmed && edit.quality === undefined;
    const quality = num(edit.quality, 40, 100, 85);

    const output = path.join(dir, `output${ext}`);
    const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y"];
    if (trimmed) args.push("-ss", start.toFixed(3));
    args.push(...inputArgs(file));
    if (trimmed) args.push("-t", (end - start).toFixed(3));
    args.push("-map", "0:V:0", "-map", "0:a:0?", "-map_metadata", "-1", "-map_chapters", "-1");
    if (copyVideo) args.push("-c:v", "copy");
    else {
      // Both codecs need even dimensions.
      args.push("-vf", [...filters, "crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0", "format=yuv420p"].join(","));
      if (webm) args.push("-c:v", "libvpx-vp9", "-b:v", "0", "-crf", String(Math.round(24 + (100 - quality) / 2)), "-row-mt", "1", "-deadline", "good", "-cpu-used", "4");
      else args.push("-c:v", "libx264", "-preset", "fast", "-crf", String(Math.round(18 + (100 - quality) / 3)));
    }
    if (muted || !info.audio) args.push("-an");
    else {
      if (volume !== 1) args.push("-af", `volume=${volume.toFixed(2)}`);
      if (volume === 1 && !trimmed) args.push("-c:a", "copy");
      else args.push(...(webm ? ["-c:a", "libopus", "-b:a", "128k"] : ["-c:a", "aac", "-b:a", "160k"]));
    }
    if (!webm) args.push("-movflags", "+faststart");
    args.push("-progress", "pipe:1", "-nostats", output);

    await exec("ffmpeg", args, {
      signal,
      onOutput: (text) => {
        const time = [...text.matchAll(/out_time_us=(\d+)/g)].at(-1)?.[1];
        if (time) onProgress?.(Math.min(1, Number(time) / 1e6 / (end - start)));
      },
    });
    return readFile(output);
  });
}

/** iPhone and camera recordings (.mov) rarely play in browsers: turns them into an MP4 every browser understands. */
export function movToMp4(body: Buffer) {
  return withTempFile(body, ".mov", async (file, dir) => {
    const output = path.join(dir, "output.mp4");
    await exec("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...inputArgs(file),
      "-map", "0:V:0", "-map", "0:a:0?", "-map_metadata", "-1",
      "-vf", "crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0,format=yuv420p",
      "-c:v", "libx264", "-preset", "fast", "-crf", "21", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", output,
    ]);
    return readFile(output);
  });
}
