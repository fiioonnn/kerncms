"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

/** Shortest part that can be kept, in seconds. */
const MIN_LENGTH = 0.5;
const FRAMES = 12;

/** 83.4 → "1:23,4" */
export function formatTime(seconds: number) {
  const tenths = Math.round(seconds * 10);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, "0")},${tenths % 10}`;
}

/** Playback, scrubbing and the kept part of a video. `start`/`end` are seconds. */
export function VideoTimeline({
  videoRef,
  src,
  duration,
  start,
  end,
  canTrim,
  onPreview,
  onCommit,
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  src: string;
  duration: number;
  start: number;
  end: number;
  /** Shows the handles; without them the strip is only for scrubbing. */
  canTrim: boolean;
  onPreview: (range: { start: number; end: number }) => void;
  onCommit: (range: { start: number; end: number }) => void;
}) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const track = useRef<HTMLDivElement>(null);

  // Follow the video and stay inside the kept part while it plays.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let frame = 0;
    const follow = () => {
      if (!video.paused && (video.currentTime >= end || video.currentTime < start - 0.1)) video.currentTime = start;
      setTime(video.currentTime);
      if (!video.paused) frame = requestAnimationFrame(follow);
    };
    const sync = () => {
      setPlaying(!video.paused);
      cancelAnimationFrame(frame);
      follow();
    };
    // The kept part reaches the end of the file: start over there, too.
    const restart = () => {
      video.currentTime = start;
      void video.play().catch(() => {});
    };
    if (!video.paused) sync();
    // timeupdate keeps the loop going in a background tab, where no animation frames run.
    const events = ["play", "pause", "seeked", "timeupdate"];
    for (const event of events) video.addEventListener(event, sync);
    video.addEventListener("ended", restart);
    return () => {
      cancelAnimationFrame(frame);
      for (const event of events) video.removeEventListener(event, sync);
      video.removeEventListener("ended", restart);
    };
  }, [videoRef, start, end]);

  const percent = (seconds: number) => (duration ? Math.min(100, Math.max(0, (seconds / duration) * 100)) : 0);

  function seek(seconds: number) {
    if (videoRef.current) videoRef.current.currentTime = seconds;
    setTime(seconds);
  }

  function moved(edge: "start" | "end", to: number) {
    const min = Math.min(MIN_LENGTH, duration);
    return edge === "start" ? { start: Math.min(end - min, Math.max(0, to)), end } : { start, end: Math.max(start + min, Math.min(duration, to)) };
  }

  /** Drag on the strip (scrub) or on a handle (trim); listeners live on window so fast moves don't get lost. */
  function startDrag(e: React.PointerEvent, edge?: "start" | "end") {
    if (!duration || e.button !== 0 || !track.current) return;
    e.preventDefault();
    e.stopPropagation();
    const box = track.current.getBoundingClientRect();
    const at = (x: number) => Math.min(1, Math.max(0, (x - box.left) / box.width)) * duration;
    // Grabbing a handle beside its edge must not make it jump.
    const offset = edge ? at(e.clientX) - (edge === "start" ? start : end) : 0;
    let latest: { start: number; end: number } | null = null;
    videoRef.current?.pause();
    const move = (x: number) => {
      if (!edge) return seek(Math.min(at(x), duration - 0.01));
      latest = moved(edge, at(x) - offset);
      onPreview(latest);
      seek(Math.min(latest[edge], duration - 0.01));
    };
    if (!edge) move(e.clientX);
    const onMove = (ev: PointerEvent) => move(ev.clientX);
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      if (latest) onCommit(latest);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  /** Moves a handle with the keyboard. */
  function nudge(edge: "start" | "end", by: number) {
    const next = moved(edge, (edge === "start" ? start : end) + by);
    onCommit(next);
    seek(Math.min(next[edge], duration - 0.01));
  }

  return (
    <div className="flex shrink-0 items-center gap-3 border-t border-white/10 px-3 py-2.5 text-white/80 lg:px-4">
      <button
        type="button"
        aria-label={playing ? "Pause" : "Abspielen"}
        disabled={!duration}
        onClick={() => {
          const video = videoRef.current;
          if (video?.paused) void video.play().catch(() => {});
          else video?.pause();
        }}
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white outline-none hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white disabled:opacity-40"
      >
        {playing ? <Pause className="size-5 fill-current" strokeWidth={1.5} /> : <Play className="size-5 translate-x-px fill-current" strokeWidth={1.5} />}
      </button>
      <span className="w-14 shrink-0 text-right text-sm tabular-nums">{formatTime(time)}</span>
      {/* Room for the handles outside the strip */}
      <div className="min-w-0 flex-1 px-4">
        <div ref={track} onPointerDown={(e) => startDrag(e)} className="relative h-12 cursor-pointer touch-none select-none">
          <Filmstrip src={src} duration={duration} />
          <span className="pointer-events-none absolute inset-y-0 left-0 bg-black/65" style={{ width: `${percent(start)}%` }} />
          <span className="pointer-events-none absolute inset-y-0 right-0 bg-black/65" style={{ width: `${100 - percent(end)}%` }} />
          <span className="pointer-events-none absolute inset-y-0 border-y-2 border-white" style={{ left: `${percent(start)}%`, right: `${100 - percent(end)}%` }} />
          {canTrim && <TrimHandle edge="start" label="Anfang" value={start} duration={duration} position={percent(start)} onGrab={(e) => startDrag(e, "start")} onNudge={(by) => nudge("start", by)} />}
          {canTrim && <TrimHandle edge="end" label="Ende" value={end} duration={duration} position={percent(end)} onGrab={(e) => startDrag(e, "end")} onNudge={(by) => nudge("end", by)} />}
          <span className="pointer-events-none absolute -inset-y-1 z-20 w-0.5 -translate-x-1/2 rounded-full bg-accent shadow-[0_0_0_1px_white]" style={{ left: `${percent(time)}%` }} />
        </div>
      </div>
      <span className="hidden w-14 shrink-0 text-sm tabular-nums sm:block">{formatTime(duration)}</span>
    </div>
  );
}

function TrimHandle({
  edge,
  label,
  value,
  duration,
  position,
  onGrab,
  onNudge,
}: {
  edge: "start" | "end";
  label: string;
  value: number;
  duration: number;
  /** Percent of the strip. */
  position: number;
  onGrab: (e: React.PointerEvent) => void;
  onNudge: (seconds: number) => void;
}) {
  return (
    <span
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuenow={value}
      aria-valuetext={formatTime(value)}
      onPointerDown={onGrab}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }[e.key];
        if (!step) return;
        e.preventDefault();
        onNudge(step);
      }}
      className={cn(
        "absolute inset-y-0 z-10 flex w-4 cursor-ew-resize touch-none items-center justify-center bg-white outline-none focus-visible:ring-2 focus-visible:ring-accent",
        edge === "start" ? "-translate-x-full rounded-l-lg" : "rounded-r-lg",
      )}
      style={{ left: `${position}%` }}
    >
      <span className="h-5 w-0.5 rounded-full bg-black/40" />
    </span>
  );
}

/** Evenly spaced frames of the video as the background of the timeline. */
function Filmstrip({ src, duration }: { src: string; duration: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current;
    const context = target?.getContext("2d");
    if (!target || !context || !duration) return;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    let index = 0;
    const next = () => { video.currentTime = ((index + 0.5) / FRAMES) * duration; };
    const draw = () => {
      const width = target.width / FRAMES;
      // Fill each cell like object-fit: cover.
      const scale = Math.max(width / video.videoWidth, target.height / video.videoHeight);
      const w = width / scale;
      const h = target.height / scale;
      context.drawImage(video, (video.videoWidth - w) / 2, (video.videoHeight - h) / 2, w, h, index * width, 0, width, target.height);
      if (++index < FRAMES) next();
    };
    video.addEventListener("loadeddata", next, { once: true });
    video.addEventListener("seeked", draw);
    video.src = src;
    return () => {
      video.removeEventListener("loadeddata", next);
      video.removeEventListener("seeked", draw);
      video.removeAttribute("src");
      video.load();
    };
  }, [src, duration]);
  return <canvas ref={canvas} aria-hidden width={FRAMES * 160} height={96} className="absolute inset-0 size-full bg-white/10" />;
}
