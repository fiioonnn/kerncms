"use client";

import { useCan } from "@/components/kern/kern-provider";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import {
  ChevronDown,
  Copy,
  Crop,
  Crosshair,
  ImageIcon,
  Info,
  FlipHorizontal2,
  FlipVertical2,
  Loader2,
  Redo2,
  Replace,
  RotateCcw,
  RotateCw,
  Save,
  Settings2,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  Undo2,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import { formatBytes } from "@/components/actions/common";
import { reloadMedia, saveVideoEdit } from "@/components/kern/use-media";
import { Button, buttonStyles } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { toast } from "@/components/ui/toast";
import { Switch } from "@/components/ui/toggles";
import type { MediaItem } from "@/lib/kern-types";
import { isVideoFile } from "@/lib/media-types";
import { cn } from "@/lib/utils";
import { saveImageEdit, saveMediaMeta } from "@/server/actions/media";
import type { ImageEdit } from "@/server/media";
import { formatTime, VideoTimeline } from "./video-timeline";

/* ---------- Model ---------- */

type Adjust = { brightness: number; contrast: number; saturation: number; warmth: number };
type FilterId = NonNullable<ImageEdit["filter"]>;
type CropRect = { left: number; top: number; width: number; height: number };
type Handle = "move" | "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";

const MIN_CROP = 8;
const FULL: CropRect = { left: 0, top: 0, width: 100, height: 100 };

type EditState = {
  aspect: string;
  /** Clockwise quarter turns in degrees: 0, 90, 180, 270. */
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  /** Crop frame in percent of the rotated image. */
  crop: CropRect;
  adjust: Adjust;
  filter: FilterId;
  /** Videos: kept part in seconds (end: null = to the end) and sound in percent. */
  start: number;
  end: number | null;
  muted: boolean;
  volume: number;
};

const initialState: EditState = {
  aspect: "free",
  rotation: 0,
  flipX: false,
  flipY: false,
  crop: FULL,
  adjust: { brightness: 0, contrast: 0, saturation: 0, warmth: 0 },
  filter: "none",
  start: 0,
  end: null,
  muted: false,
  volume: 100,
};

const aspects = [
  { value: "free", label: "Frei", ratio: undefined },
  { value: "1:1", label: "1:1", ratio: 1 },
  { value: "4:3", label: "4:3", ratio: 4 / 3 },
  { value: "3:2", label: "3:2", ratio: 3 / 2 },
  { value: "16:9", label: "16:9", ratio: 16 / 9 },
  { value: "3:4", label: "3:4", ratio: 3 / 4 },
  { value: "9:16", label: "9:16", ratio: 9 / 16 },
];

/** The same presets the server applies (src/server/grading.ts), as multipliers and a warmth shift. */
const filters: { id: FilterId; label: string; saturation: number; contrast: number; warmth: number; mono?: boolean }[] = [
  { id: "none", label: "Original", saturation: 1, contrast: 0, warmth: 0 },
  { id: "warm", label: "Warm", saturation: 1, contrast: 0, warmth: 0.25 },
  { id: "cool", label: "Kühl", saturation: 1, contrast: 0, warmth: -0.25 },
  { id: "vivid", label: "Kräftig", saturation: 1.35, contrast: 0.1, warmth: 0 },
  { id: "fade", label: "Blass", saturation: 0.75, contrast: -0.15, warmth: 0 },
  { id: "vintage", label: "Vintage", saturation: 0.8, contrast: 0, warmth: 0.25 },
  { id: "mono", label: "Schwarzweiß", saturation: 1, contrast: 0, warmth: 0, mono: true },
];

const adjustments: { key: keyof Adjust; label: string }[] = [
  { key: "brightness", label: "Helligkeit" },
  { key: "contrast", label: "Kontrast" },
  { key: "saturation", label: "Sättigung" },
  { key: "warmth", label: "Wärme" },
];

const maxWidths = [
  { label: "Originalgröße", value: "original" },
  { label: "2560 px", value: "2560" },
  { label: "1920 px", value: "1920" },
  { label: "1280 px", value: "1280" },
  { label: "800 px", value: "800" },
];

const formats = [
  { label: "Original", ratio: 0 },
  { label: "Quadrat", ratio: 1 },
  { label: "Hochformat", ratio: 3 / 4 },
  { label: "Banner", ratio: 16 / 9 },
];

type Tool = "details" | "trim" | "sound" | "crop" | "adjust" | "filter" | "focus" | "output";

const tools: { id: Tool; label: string; icon: LucideIcon; only?: "image" | "video" }[] = [
  { id: "details", label: "Details", icon: Info },
  { id: "trim", label: "Kürzen", icon: Scissors, only: "video" },
  { id: "crop", label: "Crop", icon: Crop },
  { id: "adjust", label: "Anpassen", icon: SlidersHorizontal },
  { id: "filter", label: "Filter", icon: Sparkles },
  { id: "focus", label: "Fokus", icon: Crosshair, only: "image" },
  { id: "sound", label: "Ton", icon: Volume2, only: "video" },
  { id: "output", label: "Ausgabe", icon: Settings2 },
];

/** Live preview of the server pipeline: modulate → contrast → grayscale → warmth (SVG colour matrix). */
function previewFilter(s: Pick<EditState, "adjust" | "filter">, warmthFilterId: string) {
  const f = filters.find((x) => x.id === s.filter) ?? filters[0];
  const brightness = 1 + s.adjust.brightness / 100;
  const saturation = Math.max(0, (1 + s.adjust.saturation / 100) * f.saturation);
  const contrast = 1 + s.adjust.contrast / 100 + f.contrast;
  const parts = [`brightness(${brightness})`, `saturate(${saturation})`, `contrast(${contrast})`];
  if (f.mono) parts.push("grayscale(1)");
  if (s.adjust.warmth / 100 + f.warmth !== 0) parts.push(`url(#${warmthFilterId})`);
  return parts.join(" ");
}

function warmthOf(s: Pick<EditState, "adjust" | "filter">) {
  return s.adjust.warmth / 100 + (filters.find((x) => x.id === s.filter)?.warmth ?? 0);
}

/** Height/width factor in percent units for a locked aspect ratio, or undefined when free. */
function lockFactor(aspect: string, imageRatio: number) {
  const ratio = aspects.find((a) => a.value === aspect)?.ratio;
  return ratio ? imageRatio / ratio : undefined;
}

/** Largest centred crop frame for an aspect ratio. */
function fitCrop(aspect: string, imageRatio: number): CropRect {
  const k = lockFactor(aspect, imageRatio);
  if (!k) return FULL;
  let width = 100;
  let height = width * k;
  if (height > 100) {
    height = 100;
    width = height / k;
  }
  return { left: (100 - width) / 2, top: (100 - height) / 2, width, height };
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** New frame after dragging `handle` by dx/dy (percent), respecting bounds and the aspect lock. */
function resizeCrop(r: CropRect, handle: Handle, dx: number, dy: number, k: number | undefined): CropRect {
  if (handle === "move") {
    return { ...r, left: clamp(r.left + dx, 0, 100 - r.width), top: clamp(r.top + dy, 0, 100 - r.height) };
  }
  const west = handle.includes("w");
  const east = handle.includes("e");
  const north = handle.includes("n");
  const south = handle.includes("s");
  const right = r.left + r.width;
  const bottom = r.top + r.height;

  if (k) {
    // Locked: corners only. Width follows the pointer, height follows the ratio.
    const anchorX = east ? r.left : right;
    const anchorY = south ? r.top : bottom;
    const maxW = Math.min(east ? 100 - anchorX : anchorX, (south ? 100 - anchorY : anchorY) / k);
    const width = clamp(east ? r.width + dx : r.width - dx, MIN_CROP, maxW);
    const height = width * k;
    return { left: east ? anchorX : anchorX - width, top: south ? anchorY : anchorY - height, width, height };
  }

  const left = west ? clamp(r.left + dx, 0, right - MIN_CROP) : r.left;
  const newRight = east ? clamp(right + dx, r.left + MIN_CROP, 100) : right;
  const top = north ? clamp(r.top + dy, 0, bottom - MIN_CROP) : r.top;
  const newBottom = south ? clamp(bottom + dy, r.top + MIN_CROP, 100) : bottom;
  return { left, top, width: newRight - left, height: newBottom - top };
}

const isFull = (c: CropRect) => c.left <= 0.01 && c.top <= 0.01 && c.width >= 99.99 && c.height >= 99.99;

/* ---------- Component ---------- */

/** Full-screen editor for images and videos. */
export function MediaEditor({
  item,
  open,
  onOpenChange,
  onSaved,
  details,
  detailActions,
  deleteAction,
  startWithDetails = false,
}: {
  details?: React.ReactNode;
  detailActions?: React.ReactNode;
  deleteAction?: React.ReactNode;
  startWithDetails?: boolean;
  item: MediaItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the saved file (the same one, or the new copy). */
  onSaved?: (item: MediaItem) => void;
}) {
  const router = useRouter();
  const isVideo = isVideoFile(item.name);
  const firstTool = details && startWithDetails ? "details" : isVideo ? "trim" : "crop";
  const [tool, setTool] = useState<Tool>(firstTool);
  const [history, setHistory] = useState<EditState[]>([initialState]);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState<EditState>(initialState);
  const [compare, setCompare] = useState(false);
  const [zoom, changeZoom] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ id: number; x: number; y: number; start: typeof pan } | null>(null);
  const moved = useRef(false);
  const extra = Math.max(0, (zoom - 100) / 200);

  function setZoom(value: number) {
    if (value <= 100) setPan({ x: 0, y: 0 });
    changeZoom(value);
  }

  function startPan(e: React.PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    moved.current = false;
    if (!extra) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: pan };
  }

  function movePan(e: React.PointerEvent<HTMLDivElement>) {
    const origin = drag.current;
    if (!extra || origin?.id !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (!moved.current && Math.hypot(dx, dy) < 4) return;
    moved.current = true;
    setPan({
      x: clamp(origin.start.x + dx / (e.currentTarget.offsetWidth * extra), -1, 1),
      y: clamp(origin.start.y + dy / (e.currentTarget.offsetHeight * extra), -1, 1),
    });
  }
  const [dragging, setDragging] = useState(false);
  const [formatPreview, setFormatPreview] = useState(formats[0]);
  const [focus, setFocus] = useState({ x: item.focusX, y: item.focusY });
  const [width, setWidth] = useState("original");
  const [quality, setQuality] = useState(85);
  const [natural, setNatural] = useState({ w: item.width ?? 0, h: item.height ?? 0 });
  /** Below lg the tool panel is a bottom sheet; tapping the active tool collapses it. */
  const [panelOpen, setPanelOpen] = useState(true);
  const [saving, startSave] = useTransition();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  /** Progress of a video being rendered, 0 to 1. */
  const [progress, setProgress] = useState(0);
  const rendering = useRef<AbortController | null>(null);
  const [savingFocus, startFocus] = useTransition();
  const stageRef = useRef<HTMLDivElement>(null);
  const canCopy = useCan("media.upload");
  const warmthId = `warmth-${useId().replace(/:/g, "")}`;

  const s = draft;
  const isPng = /\.png$/i.test(item.name);

  function preview(next: Partial<EditState>) {
    setDraft((d) => ({ ...d, ...next }));
  }

  function commit(next: Partial<EditState>) {
    const merged = { ...draft, ...next };
    setDraft(merged);
    const trimmed = history.slice(0, index + 1);
    setHistory([...trimmed, merged]);
    setIndex(trimmed.length);
  }

  function undo() {
    if (index === 0) return;
    setIndex(index - 1);
    setDraft(history[index - 1]);
  }

  function redo() {
    if (index >= history.length - 1) return;
    setIndex(index + 1);
    setDraft(history[index + 1]);
  }

  function reset() {
    if (hasEdits) commit(initialState);
    setFocus({ x: item.focusX, y: item.focusY });
    setWidth("original");
    setQuality(85);
    setCompare(false);
    setFormatPreview(formats[0]);
    setZoom(100);
  }

  function close() {
    onOpenChange(false);
    setDraft(initialState);
    setHistory([initialState]);
    setIndex(0);
    setTool(firstTool);
    setPanelOpen(true);
    setCompare(false);
    setZoom(100);
    setWidth("original");
    setQuality(85);
    setFormatPreview(formats[0]);
    setFocus({ x: item.focusX, y: item.focusY });
  }

  function selectTool(next: Tool) {
    if (next === tool) setPanelOpen((o) => !o);
    else {
      setTool(next);
      setPanelOpen(true);
    }
  }

  const shown = compare ? initialState : s;
  const end = s.end ?? duration;
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = shown.muted;
    // Players cannot go above 100 %; louder is only audible in the saved file.
    video.volume = Math.min(1, shown.volume / 100);
  }, [open, shown.muted, shown.volume]);
  const quarterTurn = shown.rotation % 180 === 90;
  const ratio = natural.w && natural.h ? natural.w / natural.h : 3 / 2;
  /** Aspect of what the stage shows: the rotated image. */
  const stageRatio = quarterTurn ? 1 / ratio : ratio;
  const rotatedPx = quarterTurn ? { w: natural.h, h: natural.w } : { w: natural.w, h: natural.h };
  const locked = lockFactor(s.aspect, stageRatio);
  const crop = s.crop;
  const hasEdits = index > 0 && JSON.stringify(s) !== JSON.stringify(initialState);
  const outputChanged = width !== "original" || (!isPng && quality !== 85);
  const focusChanged = focus.x !== item.focusX || focus.y !== item.focusY;

  function trim(range: { start: number; end: number }) {
    commit({ start: range.start < 0.05 ? 0 : range.start, end: range.end > duration - 0.05 ? null : range.end });
  }

  function rotate(by: number) {
    const rotation = (((s.rotation + by) % 360) + 360) % 360;
    commit({ rotation, crop: FULL, aspect: "free" });
  }

  /** Drag a handle (or the frame itself); listeners live on window so fast moves don’t get lost. */
  function startCropDrag(handle: Handle, e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    const stage = (e.currentTarget as HTMLElement).closest("[data-crop-stage]");
    if (!stage) return;
    const box = stage.getBoundingClientRect();
    const origin = { x: e.clientX, y: e.clientY };
    const startRect = crop;
    let latest = startRect;
    setDragging(true);

    const onMove = (ev: PointerEvent) => {
      latest = resizeCrop(startRect, handle, ((ev.clientX - origin.x) / box.width) * 100, ((ev.clientY - origin.y) / box.height) * 100, locked);
      preview({ crop: latest });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDragging(false);
      if (latest !== startRect) commit({ crop: latest });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function onStageClick(e: React.MouseEvent) {
    if (moved.current) return;
    const video = videoRef.current;
    if (video && tool !== "crop") {
      if (video.paused) void video.play().catch(() => {});
      else video.pause();
      return;
    }
    if (tool !== "focus" || !stageRef.current) return;
    const box = stageRef.current.getBoundingClientRect();
    setFocus({
      x: Math.round(clamp(((e.clientX - box.left) / box.width) * 100, 0, 100)),
      y: Math.round(clamp(((e.clientY - box.top) / box.height) * 100, 0, 100)),
    });
  }

  function saveFocus() {
    startFocus(async () => {
      const result = await saveMediaMeta(item.name, { focusX: focus.x, focusY: focus.y });
      if (!result.ok) {
        toast.error("Fokuspunkt nicht gespeichert", { description: result.error });
        return;
      }
      await reloadMedia();
      toast.success("Fokuspunkt gespeichert");
    });
  }

  function save(saveAs: "replace" | "copy") {
    const a = s.adjust;
    const edit: ImageEdit = {
      saveAs,
      ...(s.rotation && { rotate: s.rotation }),
      ...(s.flipX && { flipH: true }),
      ...(s.flipY && { flipV: true }),
      ...(!isFull(s.crop) && { crop: s.crop }),
      ...(a.brightness && { brightness: a.brightness }),
      ...(a.contrast && { contrast: a.contrast }),
      ...(a.saturation && { saturation: a.saturation }),
      ...(a.warmth && { warmth: a.warmth }),
      ...(s.filter !== "none" && { filter: s.filter }),
      ...(width !== "original" && { width: Number(width) }),
      // A video is compressed again only if something asks for it.
      ...(!isPng && (!isVideo || quality !== 85) && { quality }),
    };
    startSave(async () => {
      let name: string;
      if (isVideo) {
        videoRef.current?.pause();
        setProgress(0);
        const controller = new AbortController();
        rendering.current = controller;
        try {
          name = await saveVideoEdit(
            item.name,
            {
              ...edit,
              ...(s.start > 0 && { start: s.start }),
              ...(s.end !== null && { end: s.end }),
              ...(s.muted && { muted: true }),
              ...(s.volume !== 100 && { volume: s.volume }),
            },
            { signal: controller.signal, onProgress: setProgress },
          );
        } catch (error) {
          if (!controller.signal.aborted) toast.error("Speichern fehlgeschlagen", { description: (error as Error).message });
          return;
        } finally {
          rendering.current = null;
        }
        router.refresh();
      } else {
        const result = await saveImageEdit(item.name, edit);
        if (!result.ok) {
          toast.error("Speichern fehlgeschlagen", { description: result.error });
          return;
        }
        name = result.data.name;
      }
      if (focusChanged) await saveMediaMeta(name, { focusX: focus.x, focusY: focus.y });
      await reloadMedia();
      const res = await fetch("/api/media/list", { cache: "no-store" });
      const list = res.ok ? ((await res.json()) as MediaItem[]) : [];
      const saved = list.find((m) => m.name === name) ?? { ...item, name, value: item.value.replace(item.name, name) };
      toast.success(saveAs === "copy" ? `Als „${name}“ gespeichert` : isVideo ? "Video gespeichert" : "Bild gespeichert", {
        description:
          saveAs === "copy"
            ? "Das Original bleibt unverändert."
            : item.location === "repo"
              ? "Die Änderung ist im Entwurf und geht beim Veröffentlichen live."
              : "Die Datei liegt im Speicher und ist sofort live.",
      });
      onSaved?.(saved);
      close();
    });
  }

  const showActions = tool !== "details";
  const imageFilter = compare ? undefined : previewFilter(s, warmthId);
  const warmth = warmthOf(s);
  const pictureClass = "absolute top-1/2 left-1/2 max-w-none transition-transform duration-200 select-none";
  const pictureStyle = {
    width: quarterTurn ? `${ratio * 100}%` : "100%",
    height: quarterTurn ? `${100 / ratio}%` : "100%",
    transform: `translate(-50%, -50%) scale(${shown.flipX ? -1 : 1}, ${shown.flipY ? -1 : 1}) rotate(${shown.rotation}deg)`,
    filter: imageFilter,
  };

  /** The real size once the file is loaded. */
  function measured(w: number, h: number) {
    if (w && (w !== natural.w || h !== natural.h)) setNatural({ w, h });
  }

  return (
    <BaseDialog.Root open={open} onOpenChange={(next) => (next ? onOpenChange(true) : !saving && close())}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-50 bg-backdrop/40 backdrop-blur-[2px] transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <BaseDialog.Popup className="fixed inset-0 z-50 flex flex-col overflow-hidden border-border bg-surface shadow-popover outline-none transition-[scale,opacity] duration-150 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 lg:inset-4 lg:rounded-2xl lg:border">
          {/* Warmth needs per-channel scaling, which CSS filters cannot do. */}
          <svg aria-hidden className="absolute size-0">
            <filter id={warmthId} colorInterpolationFilters="sRGB">
              <feColorMatrix type="matrix" values={`${1 + warmth * 0.15} 0 0 0 0  0 1 0 0 0  0 0 ${1 - warmth * 0.15} 0 0  0 0 0 1 0`} />
            </filter>
          </svg>

          {/* Header */}
          <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border px-3 lg:gap-3 lg:px-4">
            <div className="flex min-w-0 flex-1 flex-col leading-tight">
              <BaseDialog.Title className="truncate text-base font-semibold">{item.name}</BaseDialog.Title>
              <BaseDialog.Description className="truncate text-sm text-muted">
                {formatBytes(item.size)}
                {natural.w ? ` · ${natural.w} × ${natural.h} px` : ""}
                {duration ? ` · ${formatTime(duration)}` : ""}
              </BaseDialog.Description>
            </div>

            {!showActions && detailActions}
            {showActions && (
              <>
                <div className="mr-auto hidden shrink-0 items-center gap-1 lg:flex">
                  <Tooltip label="Rückgängig">
                    <Button variant="ghost" size="icon" aria-label="Rückgängig" disabled={saving || index === 0} onClick={undo}>
                      <Undo2 strokeWidth={1.75} />
                    </Button>
                  </Tooltip>
                  <Tooltip label="Wiederholen">
                    <Button variant="ghost" size="icon" aria-label="Wiederholen" disabled={saving || index >= history.length - 1} onClick={redo}>
                      <Redo2 strokeWidth={1.75} />
                    </Button>
                  </Tooltip>
                  <span className="mx-2 h-6 w-px bg-border" />
                  <Tooltip label="Vorher/Nachher – für das Original gedrückt halten">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Vorher/Nachher"
                      onPointerDown={() => setCompare(true)}
                      onPointerUp={() => setCompare(false)}
                      onPointerLeave={() => setCompare(false)}
                      onPointerCancel={() => setCompare(false)}
                      onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") setCompare(true); }}
                      onKeyUp={() => setCompare(false)}
                      onBlur={() => setCompare(false)}
                      className={cn(compare && "bg-subtle")}
                    >
                      <SplitSquareHorizontal strokeWidth={1.75} />
                    </Button>
                  </Tooltip>
                </div>

                <Tooltip label="Zurücksetzen">
                  <Button variant="ghost" size="icon" aria-label="Zurücksetzen" onClick={reset}
                    disabled={saving || (!hasEdits && !outputChanged && !focusChanged && zoom === 100)}>
                    <RotateCcw strokeWidth={1.75} />
                  </Button>
                </Tooltip>
                {deleteAction}
                <Menu>
                  <MenuTrigger
                    disabled={saving || (!hasEdits && !outputChanged && !focusChanged)}
                    className={buttonStyles({ className: "max-sm:gap-2 max-sm:px-3 data-popup-open:bg-accent-hover" })}
                  >
                    {saving ? <Loader2 className="animate-spin" /> : <Save strokeWidth={1.75} className="max-sm:hidden" />}
                    Speichern
                    <ChevronDown className="size-4" />
                  </MenuTrigger>
                  <MenuContent className="w-72">
                    <MenuItem icon={Replace} onClick={() => save("replace")} className="h-auto py-2.5">
                      <span className="flex flex-col">
                        <span>Ersetzen</span>
                        <span className="text-sm text-muted">An allen Stellen ersetzen</span>
                      </span>
                    </MenuItem>
                    {canCopy && <MenuItem icon={Copy} onClick={() => save("copy")} className="h-auto py-2.5">
                      <span className="flex flex-col">
                        <span>Als Kopie speichern</span>
                        <span className="text-sm text-muted">Original bleibt erhalten</span>
                      </span>
                    </MenuItem>}
                  </MenuContent>
                </Menu>
              </>
            )}
            <Tooltip label="Schließen">
              <BaseDialog.Close aria-label="Schließen" disabled={saving} className={buttonStyles({ variant: "ghost", size: "icon" })}>
                <X strokeWidth={1.75} />
              </BaseDialog.Close>
            </Tooltip>
          </header>

          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            {/* Tool rail: left column on desktop, bottom bar below lg */}
            <nav
              aria-label="Werkzeuge"
              className="order-last flex shrink-0 gap-1 overflow-auto border-t border-border p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] lg:order-none lg:w-24 lg:flex-col lg:border-t-0 lg:border-r lg:p-2"
            >
              {tools.filter((t) => (t.id !== "details" || details) && (!t.only || t.only === (isVideo ? "video" : "image"))).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={tool === t.id}
                  aria-controls="media-editor-panel"
                  onClick={() => selectTool(t.id)}
                  className={cn(
                    "flex min-w-16 flex-1 flex-col items-center gap-1 rounded-xl px-1 py-2 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/60 lg:flex-none lg:gap-1.5 lg:py-3",
                    tool === t.id ? "bg-accent-soft text-accent" : "text-muted hover:bg-subtle hover:text-foreground",
                  )}
                >
                  <t.icon className="size-5" strokeWidth={1.75} />
                  <span className="max-w-full truncate">{t.label}</span>
                </button>
              ))}
            </nav>

            {/* Stage */}
            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[#1c1c1f]">
              {saving && isVideo && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-black/70 p-6 text-white">
                  <span className="text-[15px] font-medium tabular-nums" role="status">Video wird verarbeitet… {Math.round(progress * 100)} %</span>
                  <span className="h-1.5 w-full max-w-72 overflow-hidden rounded-full bg-white/20">
                    <span className="block h-full rounded-full bg-white transition-[width]" style={{ width: `${progress * 100}%` }} />
                  </span>
                  <Button variant="secondary" size="sm" onClick={() => rendering.current?.abort()}>Abbrechen</Button>
                </div>
              )}
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4 lg:p-8" style={{ containerType: "size" }}>
                {/* Largest box with the rotated image's aspect that fits */}
                <div
                  ref={stageRef}
                  data-crop-stage
                  onClick={onStageClick}
                  onPointerDown={startPan}
                  onPointerMove={movePan}
                  onLostPointerCapture={(e) => {
                    if (drag.current?.id === e.pointerId) drag.current = null;
                  }}
                  className={cn("relative", extra ? "touch-none cursor-grab active:cursor-grabbing" : tool === "focus" && "cursor-crosshair")}
                  style={{
                    aspectRatio: String(stageRatio),
                    width: `min(100cqw, ${stageRatio * 100}cqh)`,
                    transform: `translate(${pan.x * extra * 100}%, ${pan.y * extra * 100}%) scale(${zoom / 100})`,
                  }}
                >
                  <div className="absolute inset-0 overflow-hidden">
                    {isVideo ? (
                      <video
                        ref={videoRef}
                        src={item.src}
                        aria-label={item.alt || item.name}
                        playsInline
                        preload="auto"
                        onLoadedMetadata={(e) => {
                          measured(e.currentTarget.videoWidth, e.currentTarget.videoHeight);
                          setDuration(e.currentTarget.duration);
                        }}
                        onError={() => toast.error("Dieses Video kann der Browser nicht abspielen")}
                        className={pictureClass}
                        style={pictureStyle}
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element -- served from the site's draft checkout
                      <img
                        src={item.src}
                        alt={item.alt}
                        draggable={false}
                        onLoad={(e) => measured(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
                        className={pictureClass}
                        style={pictureStyle}
                      />
                    )}
                  </div>

                  {/* Crop overlay */}
                  {tool === "crop" && !compare && (
                    <div
                      onPointerDown={extra ? undefined : (e) => startCropDrag("move", e)}
                      className={cn(
                        extra ? "cursor-grab active:cursor-grabbing" : "cursor-move",
                        "absolute touch-none border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]",
                        !dragging && "transition-[left,top,width,height] duration-200",
                      )}
                      style={{ left: `${crop.left}%`, top: `${crop.top}%`, width: `${crop.width}%`, height: `${crop.height}%` }}
                    >
                      <span className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/50" />
                      <span className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/50" />
                      <span className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/50" />
                      <span className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/50" />

                      {/* Corner handles: large hit area, visible L-shaped mark */}
                      {(
                        [
                          ["nw", "-top-3 -left-3 cursor-nwse-resize", "top-2 left-2 border-t-4 border-l-4"],
                          ["ne", "-top-3 -right-3 cursor-nesw-resize", "top-2 right-2 border-t-4 border-r-4"],
                          ["sw", "-bottom-3 -left-3 cursor-nesw-resize", "bottom-2 left-2 border-b-4 border-l-4"],
                          ["se", "-bottom-3 -right-3 cursor-nwse-resize", "bottom-2 right-2 border-b-4 border-r-4"],
                        ] as const
                      ).map(([handle, hit, mark]) => (
                        <span key={handle} aria-hidden onPointerDown={(e) => startCropDrag(handle, e)} className={cn("absolute z-10 size-9 touch-none", hit)}>
                          <span className={cn("absolute size-5 border-white", mark)} />
                        </span>
                      ))}

                      {/* Edge handles (only when the ratio is free) */}
                      {!locked &&
                        (
                          [
                            ["n", "-top-3 left-1/2 h-6 w-14 -translate-x-1/2 cursor-ns-resize", "h-1.5 w-8"],
                            ["s", "-bottom-3 left-1/2 h-6 w-14 -translate-x-1/2 cursor-ns-resize", "h-1.5 w-8"],
                            ["w", "top-1/2 -left-3 h-14 w-6 -translate-y-1/2 cursor-ew-resize", "h-8 w-1.5"],
                            ["e", "top-1/2 -right-3 h-14 w-6 -translate-y-1/2 cursor-ew-resize", "h-8 w-1.5"],
                          ] as const
                        ).map(([handle, hit, bar]) => (
                          <span
                            key={handle}
                            aria-hidden
                            onPointerDown={(e) => startCropDrag(handle, e)}
                            className={cn("absolute z-10 flex touch-none items-center justify-center", hit)}
                          >
                            <span className={cn("rounded-full bg-white shadow", bar)} />
                          </span>
                        ))}

                      {dragging && rotatedPx.w > 0 && (
                        <span className="pointer-events-none absolute top-full left-1/2 mt-2 -translate-x-1/2 rounded-md bg-black/70 px-2 py-1 text-xs font-medium whitespace-nowrap text-white tabular-nums">
                          {Math.round((crop.width / 100) * rotatedPx.w)} × {Math.round((crop.height / 100) * rotatedPx.h)} px
                        </span>
                      )}
                    </div>
                  )}

                  {/* Focus point */}
                  {tool === "focus" && (
                    <span
                      className="pointer-events-none absolute flex size-10 -translate-1/2 items-center justify-center rounded-full border-2 border-white bg-white/20 shadow-[0_0_0_2px_rgba(0,0,0,0.25)] transition-[left,top] duration-200"
                      style={{ left: `${focus.x}%`, top: `${focus.y}%` }}
                    >
                      <span className="size-2 rounded-full bg-white" />
                    </span>
                  )}

                  {compare && <span className="absolute top-3 left-3 rounded-md bg-black/60 px-2 py-1 text-xs font-medium text-white">Original</span>}
                </div>
              </div>

              {isVideo && (
                <VideoTimeline
                  videoRef={videoRef}
                  src={item.src}
                  duration={duration}
                  start={shown.start}
                  end={shown.end ?? duration}
                  canTrim={!compare && !saving && tool !== "details"}
                  onPreview={preview}
                  onCommit={trim}
                />
              )}

              {/* Stage footer: zoom */}
              <div className="flex h-11 shrink-0 items-center justify-center gap-1 border-t border-white/10 text-sm text-white/80 lg:h-12">
                {showActions && (
                  <div className="flex lg:hidden [&_button]:size-9 [&_button]:rounded-lg [&_button]:hover:bg-white/10 [&_button]:disabled:opacity-40 [&_svg]:mx-auto [&_svg]:size-4">
                    <button type="button" aria-label="Rückgängig" disabled={saving || index === 0} onClick={undo}><Undo2 /></button>
                    <button type="button" aria-label="Wiederholen" disabled={saving || index >= history.length - 1} onClick={redo}><Redo2 /></button>
                    <button type="button" aria-label="Original anzeigen" aria-pressed={compare} onClick={() => setCompare(!compare)}><SplitSquareHorizontal /></button>
                  </div>
                )}
                <Tooltip label="Verkleinern" side="top">
                  <button
                    type="button"
                    aria-label="Verkleinern"
                    disabled={zoom <= 50}
                    onClick={() => setZoom(Math.max(50, zoom - 25))}
                    className="flex size-9 items-center justify-center rounded-lg hover:bg-white/10 disabled:opacity-40"
                  >
                    <ZoomOut className="size-[18px]" />
                  </button>
                </Tooltip>
                <button type="button" onClick={() => setZoom(100)} className="h-9 w-20 rounded-lg font-medium tabular-nums hover:bg-white/10" title="Auf 100 % setzen">
                  {zoom} %
                </button>
                <Tooltip label="Vergrößern" side="top">
                  <button
                    type="button"
                    aria-label="Vergrößern"
                    disabled={zoom >= 200}
                    onClick={() => setZoom(Math.min(200, zoom + 25))}
                    className="flex size-9 items-center justify-center rounded-lg hover:bg-white/10 disabled:opacity-40"
                  >
                    <ZoomIn className="size-[18px]" />
                  </button>
                </Tooltip>
              </div>
            </div>

            {/* Tool panel: right column on desktop, scrollable bottom sheet below lg */}
            <aside
              id="media-editor-panel"
              aria-label="Werkzeugoptionen"
              className={cn(
                "flex max-h-[45vh] shrink-0 flex-col overflow-y-auto overscroll-contain rounded-t-2xl border-t border-border bg-surface shadow-[0_-8px_24px_rgba(0,0,0,0.12)] lg:max-h-none lg:w-80 lg:rounded-none lg:border-t-0 lg:border-l lg:shadow-none",
                !panelOpen && "max-lg:hidden",
              )}
            >
              <span aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border-strong lg:hidden" />
              {tool === "details" && <Panel title="Details">{details}</Panel>}
              {tool === "trim" && (
                <Panel title="Kürzen" hint="Zieh die weißen Griffe in der Zeitleiste. Nur der helle Teil bleibt erhalten.">
                  <dl className="flex flex-col gap-2 rounded-xl bg-subtle px-4 py-3 text-[15px]">
                    {([["Anfang", s.start], ["Ende", end], ["Länge", end - s.start]] as const).map(([label, value]) => (
                      <div key={label} className="flex items-center justify-between">
                        <dt className="text-muted">{label}</dt>
                        <dd className="font-medium tabular-nums">{formatTime(value)}</dd>
                      </div>
                    ))}
                  </dl>
                  {(s.start > 0 || s.end !== null) && (
                    <Button variant="secondary" onClick={() => commit({ start: 0, end: null })}>
                      Ganzes Video behalten
                    </Button>
                  )}
                </Panel>
              )}

              {tool === "sound" && (
                <Panel title="Ton">
                  <Switch
                    label="Ton entfernen"
                    description="Macht die Datei kleiner. Videos, die von selbst starten, brauchen keinen Ton."
                    checked={s.muted}
                    onCheckedChange={(muted) => commit({ muted })}
                  />
                  {!s.muted && (
                    <Slider
                      label="Lautstärke"
                      min={0}
                      max={200}
                      step={5}
                      value={s.volume}
                      format={(v) => `${v} %`}
                      onValueChange={(volume) => preview({ volume })}
                      onValueCommitted={(volume) => commit({ volume })}
                    />
                  )}
                  {!s.muted && s.volume > 100 && <p className="text-sm text-muted">Über 100 % hörst du erst im gespeicherten Video.</p>}
                </Panel>
              )}

              {tool === "crop" && (
                <Panel title="Crop" hint="An Ecken und Kanten ziehen, um die Größe zu ändern. Den Rahmen selbst zum Verschieben ziehen.">
                  <div className="flex flex-col gap-2">
                    <span className="text-[15px] font-medium">Seitenverhältnis</span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {aspects.map((a) => (
                        <button
                          key={a.value}
                          type="button"
                          onClick={() => commit({ aspect: a.value, crop: fitCrop(a.value, stageRatio) })}
                          className={cn(
                            "h-10 rounded-lg border text-sm font-medium transition-colors",
                            s.aspect === a.value ? "border-accent bg-accent-soft text-accent" : "border-border hover:bg-subtle",
                          )}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    <span className="text-[15px] font-medium">Drehen und Spiegeln</span>
                    <div className="grid grid-cols-4 gap-1.5">
                      <ToolButton label="Links drehen" icon={RotateCcw} onClick={() => rotate(-90)} />
                      <ToolButton label="Rechts drehen" icon={RotateCw} onClick={() => rotate(90)} />
                      <ToolButton label="Horizontal spiegeln" icon={FlipHorizontal2} active={s.flipX} onClick={() => commit({ flipX: !s.flipX })} />
                      <ToolButton label="Vertikal spiegeln" icon={FlipVertical2} active={s.flipY} onClick={() => commit({ flipY: !s.flipY })} />
                    </div>
                  </div>
                  {!isFull(crop) && (
                    <Button variant="secondary" onClick={() => commit({ crop: FULL, aspect: "free" })}>
                      Zuschnitt entfernen
                    </Button>
                  )}
                </Panel>
              )}

              {tool === "adjust" && (
                <Panel title="Anpassen" hint="Doppelklick auf einen Wert setzt ihn zurück.">
                  {adjustments.map((adj) => (
                    <Slider
                      key={adj.key}
                      label={adj.label}
                      min={-100}
                      max={100}
                      value={s.adjust[adj.key]}
                      onValueChange={(v) => preview({ adjust: { ...s.adjust, [adj.key]: v } })}
                      onValueCommitted={(v) => commit({ adjust: { ...s.adjust, [adj.key]: v } })}
                    />
                  ))}
                </Panel>
              )}

              {tool === "filter" && (
                <Panel title="Filter" hint="Filter werden zusätzlich zu den Anpassungen angewendet.">
                  <div className="grid grid-cols-3 gap-2">
                    {filters.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => commit({ filter: f.id })}
                        className={cn(
                          "flex flex-col gap-1.5 rounded-xl p-1.5 text-xs font-medium transition-colors",
                          s.filter === f.id ? "bg-accent-soft text-accent ring-2 ring-accent" : "hover:bg-subtle",
                        )}
                      >
                        <FilterPreview
                          src={item.src}
                          isVideo={isVideo}
                          filter={previewFilter({ adjust: initialState.adjust, filter: f.id }, warmthId).replace(`url(#${warmthId})`, f.warmth > 0 ? "sepia(0.2)" : f.warmth < 0 ? "hue-rotate(10deg)" : "")}
                        />
                        {f.label}
                      </button>
                    ))}
                  </div>
                </Panel>
              )}

              {tool === "focus" && (
                <Panel title="Fokuspunkt" hint="Klicke ins Bild. Wenn die Website das Bild beschneidet, bleibt dieser Punkt sichtbar.">
                  <div className="flex items-center justify-between rounded-xl bg-subtle px-4 py-3 text-[15px]">
                    <span className="text-muted">Position</span>
                    <span className="font-medium tabular-nums">
                      {focus.x} % · {focus.y} %
                    </span>
                  </div>
                  <fieldset className="min-w-0">
                    <legend className="mb-2 text-[15px] font-medium">Formatvorschau</legend>
                    <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-4">
                      {formats.map((format) => (
                        <button key={format.label} type="button" aria-pressed={formatPreview === format}
                          onClick={() => setFormatPreview(format)}
                          className="flex flex-col items-center gap-1 rounded-xl border border-border py-2 text-[11px] font-medium text-muted hover:bg-subtle focus-visible:outline-accent aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent">
                          <span className="grid h-7 place-items-center" aria-hidden>
                            {format.ratio ? (
                              <span className="rounded-[3px] border-[1.5px] border-current bg-current/10"
                                style={{ aspectRatio: format.ratio, height: format.ratio > 1 ? 15 : 22 }} />
                            ) : <ImageIcon className="size-6" strokeWidth={1.5} />}
                          </span>
                          {format.label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  {formatPreview.ratio > 0 && (
                    <div className="flex justify-center rounded-xl bg-subtle">
                      {/* eslint-disable-next-line @next/next/no-img-element -- crop preview */}
                      <img src={item.src} alt={formatPreview.label} draggable={false}
                        className="w-full rounded-xl object-cover"
                        style={{ aspectRatio: formatPreview.ratio, maxWidth: `${180 * formatPreview.ratio}px`, objectPosition: `${focus.x}% ${focus.y}%` }} />
                    </div>
                  )}
                  <div className="flex flex-col gap-2">
                    <Button onClick={saveFocus} disabled={!focusChanged || savingFocus}>
                      {savingFocus && <Loader2 className="animate-spin" />}
                      Fokuspunkt speichern
                    </Button>
                    <Button variant="secondary" onClick={() => setFocus({ x: 50, y: 50 })}>
                      Zur Mitte zurücksetzen
                    </Button>
                  </div>
                </Panel>
              )}

              {tool === "output" && (
                <Panel title="Ausgabe" hint="Wie die bearbeitete Datei gespeichert wird.">
                  <Select label="Maximale Breite" items={maxWidths} value={width} onValueChange={setWidth} />
                  {isPng ? (
                    <p className="text-sm text-muted">PNG wird verlustfrei gespeichert.</p>
                  ) : (
                    <Slider label="Qualität" min={40} max={100} value={quality} format={(v) => `${v} %`} onValueChange={setQuality} />
                  )}
                  <p className="text-sm text-muted">
                    Das Format bleibt erhalten ({item.name.split(".").pop()?.toUpperCase()}). Kleinere {isVideo ? "Videos" : "Bilder"} werden nicht vergrößert.
                  </p>
                </Panel>
              )}
            </aside>
          </div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

/* ---------- Panel helpers ---------- */

function FilterPreview({ src, isVideo, filter }: { src: string; isVideo: boolean; filter: string }) {
  const className = "aspect-square w-full rounded-lg object-cover";
  if (isVideo) return <video src={`${src}#t=0.1`} aria-hidden tabIndex={-1} muted playsInline preload="metadata" className={className} style={{ filter }} />;
  // eslint-disable-next-line @next/next/no-img-element -- filter preview
  return <img src={src} alt="" draggable={false} className={className} style={{ filter }} />;
}

function Panel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-5 p-4 lg:p-5">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function ToolButton({ label, icon: Icon, onClick, active }: { label: string; icon: LucideIcon; onClick: () => void; active?: boolean }) {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className={cn(
          "flex h-11 items-center justify-center rounded-lg border transition-colors",
          active ? "border-accent bg-accent-soft text-accent" : "border-border hover:bg-subtle",
        )}
      >
        <Icon className="size-5" strokeWidth={1.75} />
      </button>
    </Tooltip>
  );
}
