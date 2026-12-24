"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, CheckSquare, Cloud, Copy, Download, FileText, FolderInput, FolderOpen, FolderPlus, ImageIcon, Link2, EllipsisVertical, Search, Settings, SlidersHorizontal, Trash2, UploadCloud, X } from "lucide-react";
import { formatBytes, UploadDialog } from "@/components/actions/common";
import { useCan } from "@/components/kern/kern-provider";
import { reloadMedia, uploadMedia, useMedia, useMediaFolders } from "@/components/kern/use-media";
import { VideoThumb } from "@/components/media/video-thumb";
import { TopbarTitle } from "@/components/layout/topbar-slot";
import { PageContainer } from "@/components/layout/page-container";
import { Button, buttonStyles } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Badge, Card } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/field";
import { Tooltip, Popover, PopoverTrigger, PopoverContent } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import type { FolderAppearance } from "@/lib/collection-appearance";
import type { MediaItem } from "@/lib/kern-types";
import { isEditableMedia, isVideoFile } from "@/lib/media-types";
import { cn } from "@/lib/utils";
import { createMediaFolder, deleteMedia, deleteMediaFolder, duplicateMedia, moveMediaToFolder, renameMediaFolder } from "@/server/actions/media";
import { downloadUrl, downloadZip } from "./media-download";
import { DRAG_TYPE, FolderNameDialog, FolderPath, FolderTile, folderName, MoveDialog, ParentFolderTile, parentOf } from "./media-folders";
import { MediaDetails } from "./media-details";

const typeFilters = [
  { value: "all", label: "Alle Dateitypen" },
  { value: "image", label: "Bilder" },
  { value: "svg", label: "Grafiken (SVG)" },
  { value: "pdf", label: "PDF" },
  { value: "video", label: "Videos" },
];

const usageFilters = [
  { value: "all", label: "Alle" },
  { value: "used", label: "Verwendet" },
  { value: "unused", label: "Unbenutzt" },
];

function matchesType(item: MediaItem, filter: string) {
  if (filter === "all") return true;
  if (filter === "svg") return item.type === "image/svg+xml";
  if (filter === "image") return item.type.startsWith("image/") && item.type !== "image/svg+xml";
  if (filter === "pdf") return item.type === "application/pdf";
  if (filter === "video") return item.type.startsWith("video/");
  return true;
}

/** Thumbnail for any media file; images use the cache-busted src from the list. */
export function MediaThumb({ item, className }: { item: MediaItem; className?: string }) {
  if (item.type.startsWith("video/")) return <VideoThumb src={item.src} label={item.alt} className={className} />;
  if (item.type === "application/pdf") {
    return (
      <div className={cn("flex items-center justify-center bg-subtle text-muted", className)}>
        <FileText className="size-10" strokeWidth={1.5} />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- served from the site's draft checkout
    <img
      src={item.src}
      alt={item.alt}
      loading="lazy"
      draggable={false}
      className={cn("bg-subtle object-cover", item.type === "image/svg+xml" && "bg-white object-contain p-[8%]", className)}
      style={{ objectPosition: `${item.focusX}% ${item.focusY}%` }}
    />
  );
}

function startMediaDrag(event: React.PointerEvent<HTMLButtonElement>, names: string[], move: (names: string[], path: string) => Promise<boolean>) {
  if (event.button !== 0 || event.pointerType !== "mouse") return;
  const source = event.currentTarget;
  const draggable = source.draggable;
  source.draggable = false;
  const { pointerId, clientX, clientY } = event;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let scrollFrame = 0;
  let latest: PointerEvent;
  const scrollParent = source.closest("main") ?? document.documentElement;
  function autoScroll() {
    const rect = scrollParent.getBoundingClientRect();
    const y = latest.clientY;
    const dy = y < Math.max(0, rect.top) + 52 ? -12 : y > Math.min(innerHeight, rect.bottom) - 52 ? 12 : 0;
    if (dy) {
      if (scrollParent.scrollHeight > scrollParent.clientHeight) scrollParent.scrollTop += dy;
      else window.scrollBy(0, dy);
    }
    scrollFrame = requestAnimationFrame(autoScroll);
  }
  let stack: ReturnType<typeof showDragStack> | undefined;
  let target: HTMLElement | null = null;
  const findTarget = (e: PointerEvent) =>
    document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-media-target]") ?? null;
  const ownFolder = source.closest("[data-media-target]");

  function finish(e?: PointerEvent) {
    controller.abort();
    cancelAnimationFrame(scrollFrame);
    source.draggable = draggable;
    target?.classList.remove("ring-2", "ring-accent");
    if (!stack) return;
    document.documentElement.removeAttribute("data-media-drag");
    if (source.hasPointerCapture(pointerId)) source.releasePointerCapture(pointerId);
    const destination = e && findTarget(e);
    const path = destination && destination !== ownFolder ? destination.dataset.mediaTarget : undefined;
    stack.finish(path !== undefined ? move(names, path) : undefined);
  }
  window.addEventListener("pointermove", e => {
    if (e.pointerId !== pointerId) return;
    latest = e;
    if (!stack) {
      if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < 5) return;
      source.setPointerCapture(pointerId);
      document.documentElement.setAttribute("data-media-drag", "");
      stack = showDragStack(e, source, names);
      scrollFrame = requestAnimationFrame(autoScroll);
    }
    stack.position(e);
    const hit = findTarget(e);
    const next = hit === ownFolder ? null : hit;
    if (next !== target) {
      target?.classList.remove("ring-2", "ring-accent");
      target = next;
      target?.classList.add("ring-2", "ring-accent");
    }
  }, options);
  window.addEventListener("pointerup", e => {
    if (e.pointerId !== pointerId) return;
    if (stack) {
      const suppress = (click: MouseEvent) => { click.preventDefault(); click.stopImmediatePropagation(); };
      window.addEventListener("click", suppress, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", suppress, true), 0);
    }
    finish(e);
  }, options);
  window.addEventListener("pointercancel", () => finish(), options);
  window.addEventListener("blur", () => finish(), options);
  window.addEventListener("keydown", e => { if (e.key === "Escape") finish(); }, options);
}

function showDragStack(event: PointerEvent, source: Element, names: string[]) {
  const duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 240;
  const isFolder = source.hasAttribute("data-folder-open");
  const selection = new Set(isFolder ? [] : names);
  const cards = [source, ...Array.from(document.querySelectorAll<HTMLElement>("[data-media-name]"))
    .filter(card => card !== source && selection.has(card.dataset.mediaName ?? ""))];
  const poses = names.length === 1 ? [[10, 10, -4]] : [
    [23, 21, -6], [39, 15, 14], [10, 14, -16], [32, 32, 8],
  ];
  const preview = document.createElement("div");
  preview.setAttribute("aria-hidden", "true");
  preview.className = "pointer-events-none fixed top-0 left-0 z-50";
  preview.style.width = names.length === 1 ? "100px" : "130px";
  preview.style.height = names.length === 1 ? "80px" : "104px";
  cards.slice(0, poses.length).forEach((card, index) => {
    const thumb = card.firstElementChild?.cloneNode(true);
    if (!(thumb instanceof HTMLElement)) return;
    thumb.querySelector("img")?.setAttribute("loading", "eager");
    const [left, top, angle] = poses[index];
    if (isFolder) thumb.classList.add("absolute", "shadow-lg");
    else thumb.className = "absolute h-[60px] w-[80px] overflow-hidden rounded-lg bg-surface shadow-lg";
    thumb.style.left = `${left}px`;
    thumb.style.top = `${top}px`;
    thumb.style.transform = `rotate(${angle}deg)`;
    thumb.dataset.dragThumb = "";
    preview.prepend(thumb);
  });
  if (names.length > 1) {
    const count = document.createElement("span");
    count.className = "absolute right-0 bottom-0 rounded-full bg-accent px-1.5 text-xs font-semibold text-white";
    count.textContent = String(names.length);
    preview.append(count);
  }
  document.body.append(preview);
  function position(e: PointerEvent) {
    preview.style.transform = `translate3d(${e.clientX - poses[0][0] - 14}px, ${e.clientY - poses[0][1] - 12}px, 0)`;
  }
  position(event);
  const tiles = cards.map(card => card.parentElement!);
  const thumbs = Array.from(preview.querySelectorAll<HTMLElement>("[data-drag-thumb]")).reverse();
  function origin(index: number) {
    const rect = (cards[index].firstElementChild ?? cards[index]).getBoundingClientRect();
    const width = thumbs[index].offsetWidth;
    const height = thumbs[index].offsetHeight;
    const box = preview.getBoundingClientRect();
    const [left, top] = poses[index];
    return `translate(${rect.left - box.left - left + (rect.width - width)/2}px, ${rect.top - box.top - top + (rect.height - height)/2}px) scale(${rect.width/width}, ${rect.height/height})`;
  }
  const timing = { duration, easing: "cubic-bezier(.2,.8,.2,1)" };
  thumbs.forEach((thumb, i) => thumb.animate([{ transform: origin(i) }, { transform: thumb.style.transform }], timing));
  tiles.forEach(tile => { tile.style.opacity = "0"; });
  function finish(result?: Promise<boolean>) {
    const restore = () => {
      preview.remove();
      tiles.forEach(tile => { tile.style.opacity = ""; });
    };
    if (result) {
      preview.animate([{ opacity: 1 }, { opacity: 0, transform: preview.style.transform + " scale(.6)" }], { ...timing, fill: "forwards" });
      void result.then(restore, restore);
    } else {
      if (names.length > 1) preview.querySelector(":scope > span")?.remove();
      const returns = thumbs.map((thumb, i) => {
        const transform = getComputedStyle(thumb).transform;
        thumb.getAnimations().forEach(animation => animation.cancel());
        const width = cards[i].getBoundingClientRect().width;
        const radius = parseFloat(getComputedStyle(tiles[i]).borderTopLeftRadius) || 0;
        return thumb.animate([
          { transform },
          { transform: origin(i), borderRadius: isFolder ? getComputedStyle(thumb).borderRadius : `${radius * 80 / Math.max(width, 1)}px`, boxShadow: "none" },
        ], { ...timing, fill: "forwards" }).finished;
      });
      void Promise.all(returns).then(restore, restore);
    }
  }
  return { position, finish };
}

export function MediaLibrary() {
  const { items } = useMedia();
  const folderItems = useMediaFolders() ?? [];
  const folders = folderItems.map((f) => f.path);
  const appearances = new Map(folderItems.map((f) => [f.path, f]));
  const canEdit = useCan("media.edit");
  const canUpload = useCan("media.upload");
  const canDelete = useCan("media.delete");
  const canMove = useCan("media.folders");
  const [folder, setFolder] = useState("");
  const [folderDialog, setFolderDialog] = useState<{ mode: "create" } | { mode: "rename"; path: string } | null>(null);
  const [folderDialogKey, setFolderDialogKey] = useState(0);
  const [dissolve, setDissolve] = useState<string | null>(null);
  const [moving, setMoving] = useState<string[] | null>(null);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("all");
  const [usage, setUsage] = useState("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** Set when deleting one file from its menu instead of the selection. */
  const [deleteOne, setDeleteOne] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [deleting, startDelete] = useTransition();
  const dragDepth = useRef(0);

  const q = query.trim().toLowerCase();
  // A search spans all folders, so both upload paths use the library root during search.
  const uploadFolder = canMove && !q ? folder : "";
  const folderRef = useRef(uploadFolder);
  useEffect(() => {
    folderRef.current = uploadFolder;
  }, [uploadFolder]);
  const scope = (items ?? []).filter((item) => q || item.folder === folder);
  const visible = scope.filter(
    (item) =>
      matchesType(item, type) &&
      (usage === "all" || (usage === "used" ? item.usedIn.length > 0 : item.usedIn.length === 0)) &&
      (!q ||
        item.name.toLowerCase().includes(q) ||
        item.alt.toLowerCase().includes(q) ||
        item.caption.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))),
  );
  const subfolders = q ? [] : folders.filter((f) => parentOf(f) === folder);
  const countIn = (path: string) => (items ?? []).filter((i) => i.folder === path || i.folder.startsWith(`${path}/`)).length;
  const detailItem = items?.find((i) => i.name === (editing ?? detail)) ?? null;
  const deleteTargets = deleteOne ? (items ?? []).filter((i) => i.name === deleteOne) : (items ?? []).filter((i) => selected.has(i.name));
  const selectedInUse = deleteTargets.filter((i) => i.usedIn.length > 0).length;


  // Drop files anywhere on the page to upload them.
  useEffect(() => {
    if (!canUpload) return;
    const hasFiles = (e: DragEvent) => !e.dataTransfer?.types.includes(DRAG_TYPE) && Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e) || document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      dragDepth.current += 1;
      setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    };
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      dragDepth.current = 0;
      setDragging(false);
      // Already handled by a drop zone (e.g. the upload dialog), or a dialog is open.
      if (e.defaultPrevented || document.querySelector('[role="dialog"],[role="alertdialog"]')) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length === 0) return;
      setUploading(files.length);
      uploadMedia(files, canMove ? folderRef.current : "")
        .then((names) => toast.success(names.length === 1 ? `„${names[0]}“ hochgeladen` : `${names.length} Dateien hochgeladen`))
        .catch((err: Error) => toast.error("Hochladen fehlgeschlagen", { description: err.message }))
        .finally(() => setUploading(0));
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [canUpload, canMove]);

  const selectionAnchor = useRef<string | null>(null);

  function toggle(name: string, range = false) {
    const anchor = selectionAnchor.current;
    if (range && anchor && selected.has(anchor)) {
      const start = visible.findIndex(item => item.name === anchor);
      const end = visible.findIndex(item => item.name === name);
      if (start >= 0 && end >= 0) {
        const batch = visible.slice(Math.min(start, end), Math.max(start, end) + 1);
        setSelected(previous => new Set([...previous, ...batch.map(item => item.name)]));
        return;
      }
    }
    selectionAnchor.current = name;
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  async function moveTo(names: string[], target: string) {
    const moved = names.filter((n) => items?.find((i) => i.name === n)?.folder !== target);
    if (moved.length === 0) return true;
    const result = await moveMediaToFolder(moved, target);
    if (!result.ok) {
      toast.error("Verschieben fehlgeschlagen", { description: result.error });
      return false;
    }
    await reloadMedia();
    setSelected(new Set());
    toast.success(`${moved.length === 1 ? `„${moved[0]}“` : `${moved.length} Dateien`} nach „${target ? folderName(target) : "Alle Medien"}“ verschoben`);
    return true;
  }

  function uploadInto(files: File[], target: string) {
    setUploading(files.length);
    uploadMedia(files, target)
      .then((names) => toast.success(`${names.length === 1 ? `„${names[0]}“` : `${names.length} Dateien`} in „${target ? folderName(target) : "Alle Medien"}“ hochgeladen`))
      .catch((err: Error) => toast.error("Hochladen fehlgeschlagen", { description: err.message }))
      .finally(() => setUploading(0));
  }

  function newFolder() {
    setFolderDialogKey((k) => k + 1);
    setFolderDialog({ mode: "create" });
  }

  async function moveFolder([from]: string[], parent: string) {
    const to = [parent, folderName(from)].filter(Boolean).join("/");
    if (from === to || parent === from || parent.startsWith(from + "/")) return false;
    if (folders.includes(to)) {
      toast.error("Dort gibt es schon einen Ordner mit diesem Namen.");
      return false;
    }
    const result = await renameMediaFolder(from, to);
    if (!result.ok) {
      toast.error("Ordner nicht verschoben", { description: result.error });
      return false;
    }
    await reloadMedia();
    toast.success("Ordner verschoben");
    return true;
  }

  async function saveFolderName(name: string, style: FolderAppearance) {
    if (!folderDialog) return false;
    if (folderDialog.mode === "create") {
      const result = await createMediaFolder([folder, name].filter(Boolean).join("/"), style);
      if (!result.ok) {
        toast.error("Ordner nicht angelegt", { description: result.error });
        return false;
      }
      await reloadMedia();
      toast.success(`Ordner „${name}“ angelegt`);
      return true;
    }
    const from = folderDialog.path;
    const to = [parentOf(from), name].filter(Boolean).join("/");
    const result = await renameMediaFolder(from, to, style);
    if (!result.ok) {
      toast.error("Ordner nicht gespeichert", { description: result.error });
      return false;
    }
    if (folder === from || folder.startsWith(`${from}/`)) setFolder(to + folder.slice(from.length));
    await reloadMedia();
    return true;
  }

  function dissolveFolder(path: string) {
    startDelete(async () => {
      const result = await deleteMediaFolder(path);
      if (!result.ok) {
        toast.error("Ordner nicht aufgelöst", { description: result.error });
        return;
      }
      await reloadMedia();
      toast.success(`Ordner „${folderName(path)}“ aufgelöst`);
    });
  }

  function duplicate(name: string) {
    startDelete(async () => {
      const result = await duplicateMedia(name);
      if (!result.ok) {
        toast.error("Duplizieren fehlgeschlagen", { description: result.error });
        return;
      }
      await reloadMedia();
      toast.success(`„${result.data.name}“ angelegt`);
    });
  }

  function removeSelected() {
    const names = deleteOne ? [deleteOne] : [...selected];
    const single = Boolean(deleteOne);
    startDelete(async () => {
      const result = await deleteMedia(names);
      if (!result.ok) {
        toast.error("Löschen fehlgeschlagen", { description: result.error });
        return;
      }
      setSelected((s) => (single ? new Set([...s].filter((n) => !names.includes(n))) : new Set()));
      await reloadMedia();
      toast.success(names.length === 1 ? `„${names[0]}“ gelöscht` : `${names.length} Dateien gelöscht`, {
        description: "Im Papierkorb noch 30 Tage wiederherstellbar.",
      });
    });
  }

  function downloadSelection() {
    const batch = (items ?? []).filter(item => selected.has(item.name));
    if (batch.length === 1) {
      const link = document.createElement("a");
      link.href = downloadUrl(batch[0].name);
      link.download = batch[0].name;
      link.click();
    } else if (batch.length) void downloadZip(batch);
  }
  const moveSelection = canMove && selected.size > 0 && (
    <MenuItem icon={FolderInput} onClick={() => setMoving([...selected])}>
      Auswahl verschieben ({selected.size})…
    </MenuItem>
  );
  const selectionActions = (
    <>
      {moveSelection}
      <MenuItem icon={Download} onClick={downloadSelection}>Als ZIP herunterladen</MenuItem>
      <MenuItem icon={X} onClick={() => setSelected(new Set())}>Auswahl aufheben</MenuItem>
      {canDelete && (
        <MenuItem icon={Trash2} danger disabled={deleting} onClick={() => {
          setDeleteOne(null);
          setConfirmDelete(true);
        }}>
          Auswahl löschen ({selected.size})…
        </MenuItem>
      )}
    </>
  );

  const content = (
    <PageContainer className="@container min-h-[calc(100dvh-4rem)] pt-4 lg:pt-4">
      <TopbarTitle>
        <FolderPath folder={q ? "" : folder} onOpen={setFolder} onMove={(names, target) => void moveTo(names, target)} canEdit={canMove && !q} />
      </TopbarTitle>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="relative w-full @min-[34rem]:min-w-0 @min-[34rem]:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted" strokeWidth={1.75} />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Medien durchsuchen" placeholder="Alle Medien durchsuchen …" className="pl-11" />
        </div>
        <Popover>
          <Tooltip label="Medien filtern">
            <PopoverTrigger className={buttonStyles({ variant: "secondary", className: "relative mr-auto px-3" })} aria-label="Medien filtern">
              <SlidersHorizontal />
              <span className="hidden @sm:inline">Filter</span>
              {(type !== "all" || usage !== "all") && <span className="absolute top-1 right-1 size-2 rounded-full bg-accent" />}
            </PopoverTrigger>
          </Tooltip>
          <PopoverContent className="flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 p-4">
            <Select label="Dateityp" items={typeFilters} value={type} onValueChange={setType} className="w-full" />
            <Select label="Verwendung" items={usageFilters} value={usage} onValueChange={setUsage} className="w-full" />
            <div className="flex items-center justify-between text-sm text-muted">
              <span>{visible.length} von {scope.length} Dateien</span>
              <Button variant="ghost" size="sm" onClick={() => { setType("all"); setUsage("all"); }}>Zurücksetzen</Button>
            </div>
          </PopoverContent>
        </Popover>
        {canUpload && <UploadDialog folder={uploadFolder} triggerClassName={buttonStyles({ className: "px-3 sm:px-5" })} />}
        {canMove && !q && (
          <Menu>
            <Tooltip label="Mehr">
              <MenuTrigger aria-label="Mehr" className={buttonStyles({ variant: "secondary", size: "icon" })}>
                <EllipsisVertical />
              </MenuTrigger>
            </Tooltip>
            <MenuContent>
              <MenuItem icon={FolderPlus} onClick={newFolder}>Neuer Ordner</MenuItem>
            </MenuContent>
          </Menu>
        )}
      </div>

      {/* Selection bar */}
      {selected.size > 0 && (
        // Floating at the bottom centre of the content area (the sidebar is 18rem wide from lg).
        <div
          role="toolbar"
          aria-label="Auswahl"
          className="fixed bottom-6 left-1/2 z-40 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl border border-border bg-surface p-2 pl-5 shadow-popover lg:left-[calc(50%+9rem)] lg:max-w-[calc(100vw-20rem)]"
        >
          <span className="mr-1 text-[15px] font-medium whitespace-nowrap">{selected.size === 1 ? "1 Datei ausgewählt" : `${selected.size} Dateien ausgewählt`}</span>
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set(visible.map((i) => i.name)))}>
            Alle sichtbaren auswählen
          </Button>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setSelected(new Set())}>
              <X />
              Auswahl aufheben
            </Button>
            <Button variant="secondary" size="sm" onClick={downloadSelection}><Download />Herunterladen</Button>
            {canMove && <Button variant="secondary" size="sm" onClick={() => setMoving([...selected])}>
              <FolderInput />
              Verschieben
            </Button>}
            {canDelete && <Button variant="danger" size="sm" disabled={deleting} onClick={() => setConfirmDelete(true)}>
              <Trash2 />
              Löschen
            </Button>}
          </div>
        </div>
      )}

      {uploading > 0 && (
        <div className="mb-5 flex items-center gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-[15px] text-accent">
          <UploadCloud className="size-5 animate-pulse" />
          {uploading === 1 ? "1 Datei wird hochgeladen…" : `${uploading} Dateien werden hochgeladen…`}
        </div>
      )}

      {items !== null && !q && (folder || subfolders.length > 0) && (
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
          {folder && (
            <ParentFolderTile folder={folder} onOpen={setFolder} canMove={canMove}
              onMove={(names) => void moveTo(names, parentOf(folder))} />
          )}
          {subfolders.map((path) => (
            <FolderTile
              key={path}
              path={path}
              appearance={appearances.get(path)}
              count={countIn(path)}
              canEdit={canMove}
              onDragFolder={e => startMediaDrag(e, [path], moveFolder)}
              onDownload={() => void downloadZip(items, path, folders)}
              onOpen={() => setFolder(path)}
              onMove={(names) => void moveTo(names, path)}
              onUpload={canUpload ? (files) => uploadInto(files, path) : undefined}
              onRename={() => {
                setFolderDialogKey((k) => k + 1);
                setFolderDialog({ mode: "rename", path });
              }}
              onDelete={() => setDissolve(path)}
            />
          ))}
        </div>
      )}

      {items === null ? (
        <div className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/3] w-full rounded-2xl" />
          ))}
        </div>
      ) : visible.length === 0 && subfolders.length === 0 ? (
        <Card>
          {!q && folder && scope.length === 0 ? (
            <EmptyState
              icon={FolderOpen}
              title="Ordner ist leer"
              description={canUpload && canMove ? "Zieh Dateien hierher, auf diese Seite oder auf den Ordner in der Übersicht." : "In diesem Ordner liegen noch keine Dateien."}
              action={canUpload && canMove && <UploadDialog folder={folder} />}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={ImageIcon}
              title="Noch keine Medien"
              description={canUpload ? "Ziehe Bilder und Videos einfach auf diese Seite oder lade sie über den Button hoch." : "Hier erscheinen Bilder und Videos, sobald jemand welche hochlädt."}
              action={canUpload && <UploadDialog />}
            />
          ) : (
            <EmptyState icon={Search} title="Keine Treffer" description="Ändere die Suche oder die Filter." />
          )}
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
        {visible.length > 0 && (
        <div className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
          {visible.map((item) => {
            const isSelected = selected.has(item.name);
            const actions = selected.size > 1 ? selectionActions : (
              <MediaActions
                item={item}
                canEdit={canEdit}
                selected={isSelected}
                onEdit={() => setEditing(item.name)}
                onDuplicate={() => duplicate(item.name)}
                onMove={() => setMoving([item.name])}
                onSelect={() => toggle(item.name)}
                onDelete={() => {
                  setDeleteOne(item.name);
                  setConfirmDelete(true);
                }}
              />
            );
            return (
              <ContextMenu key={item.name}>
              <ContextMenuTrigger
                className={cn(
                  // The focus ring sits on the card (outside the image) so it is not cut off.
                  "group @container/tile relative select-none flex flex-col overflow-hidden rounded-2xl border bg-surface shadow-card transition-shadow hover:shadow-popover has-[[data-card-open]:focus-visible]:border-accent has-[[data-card-open]:focus-visible]:ring-4 has-[[data-card-open]:focus-visible]:ring-accent/30",
                  isSelected ? "border-accent ring-4 ring-accent/20" : "border-border",
                )}
              >
                <button
                  type="button"
                  data-card-open
                  data-media-name={item.name}
                  draggable={canMove}
                  onDragStart={e => {
                    if (document.documentElement.hasAttribute("data-media-drag")) {
                      e.preventDefault();
                      return;
                    }
                    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(isSelected ? [...selected] : [item.name]));
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onPointerDown={canMove ? e => startMediaDrag(e, isSelected ? [...selected] : [item.name], moveTo) : undefined}
                  onClick={(event) => {
                    if ((canMove || canDelete) && (selected.size || event.shiftKey || event.metaKey || event.ctrlKey)) {
                      toggle(item.name, event.shiftKey);
                    } else {
                      setDetail(item.name);
                    }
                  }}
                  className={cn("flex flex-col text-left outline-none select-none", canMove && "cursor-grab active:cursor-grabbing")}
                >
                  <div className="pointer-events-none aspect-[4/3] w-full overflow-hidden">
                    <MediaThumb item={item} className="size-full" />
                  </div>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-0.5 bg-linear-to-t from-black/90 via-black/65 to-transparent pt-6 pr-12 pb-2 pl-2 text-white opacity-0 transition-opacity group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 @min-[14rem]/tile:pb-3 @min-[14rem]/tile:pl-3">
                    <span className="truncate text-sm font-medium">{item.name}</span>
                    <span className="flex flex-wrap items-center gap-x-2 text-xs text-white/90">
                      <span className="flex flex-wrap gap-x-1">
                        {item.width && item.height ? <span>{item.width} × {item.height}</span> : null}
                        <span>{formatBytes(item.size)}</span>
                      </span>
                      {item.usedIn.length === 0 && <span className="hidden shrink-0 text-xs @min-[18rem]/tile:inline">· unbenutzt</span>}
                      {item.location !== "repo" && (
                        <span className="ml-auto hidden shrink-0 items-center gap-1 text-xs @min-[16rem]/tile:flex" title={item.location === "s3" ? "Liegt im eigenen S3-Speicher" : "Liegt im kerncms-Speicher"}>
                          <Cloud className="size-3.5" strokeWidth={2} />
                          {item.location === "s3" ? "S3" : "kerncms"}
                        </span>
                      )}
                    </span>
                  </div>
                </button>
                {item.status !== "live" && (
                  <Badge tone="warning" className="pointer-events-none absolute top-3 left-3 h-6 px-2 text-xs">
                    {item.status === "new" ? "Neu" : "Entwurf"}
                  </Badge>
                )}
                {(canMove || canDelete) && (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isSelected}
                    aria-label={`${item.name} auswählen`}
                    onClick={(event) => toggle(item.name, event.shiftKey)}
                    className={cn(
                      "absolute top-3 right-3 flex size-7 items-center justify-center rounded-md border-2 transition-opacity outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent",
                      isSelected
                        ? "border-accent bg-accent text-white opacity-100"
                        : "border-white bg-black/20 text-transparent opacity-0 group-hover:opacity-100",
                      selected.size > 0 && "opacity-100",
                    )}
                  >
                    <Check className="size-4" strokeWidth={3} />
                  </button>
                )}
                {/* Same actions as the right-click menu, for touch and keyboard. */}
                <Menu>
                  <Tooltip label={`Aktionen für ${item.name}`}>
                    <MenuTrigger
                      aria-label={`Aktionen für ${item.name}`}
                      className="absolute right-2 bottom-2 flex size-9 items-center justify-center rounded-lg bg-transparent text-white opacity-0 transition-opacity outline-none group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 pointer-coarse:opacity-100 data-popup-open:opacity-100 focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <Settings strokeWidth={1.75} className="size-5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]" aria-hidden />
                    </MenuTrigger>
                  </Tooltip>
                  <MenuContent>{actions}</MenuContent>
                </Menu>
              </ContextMenuTrigger>
              <ContextMenuContent>{actions}</ContextMenuContent>
              </ContextMenu>
            );
          })}
        </div>
        )}
        </div>
      )}

      {detailItem && (
        <MediaDetails
          key={detailItem.name}
          item={detailItem}
          canEdit={canEdit}
          open
          startEditing={editing !== null}
          onOpenChange={(open) => {
            if (!open) {
              setDetail(null);
              setEditing(null);
            }
          }}
          tagSuggestions={[...new Set((items ?? []).flatMap((i) => i.tags))].sort((a, b) => a.localeCompare(b, "de"))}
        />
      )}

      {folderDialog && (
        <FolderNameDialog
          key={folderDialogKey}
          open
          onOpenChange={(open) => !open && setFolderDialog(null)}
          title={folderDialog.mode === "create" ? "Neuer Ordner" : "Ordner bearbeiten"}
          appearance={folderDialog.mode === "rename" ? appearances.get(folderDialog.path) : undefined}
          initial={folderDialog.mode === "rename" ? folderName(folderDialog.path) : ""}
          parent={folderDialog.mode === "create" ? folder : parentOf(folderDialog.path)}
          confirmLabel={folderDialog.mode === "create" ? "Anlegen" : "Speichern"}
          onSubmit={saveFolderName}
        />
      )}

      {moving && (
        <MoveDialog
          key={moving.join("|")}
          open
          onOpenChange={(open) => !open && setMoving(null)}
          count={moving.length}
          folders={folders}
          current={folder}
          onMove={(target) => moveTo(moving, target)}
        />
      )}

      <ConfirmDialog
        open={dissolve !== null}
        onOpenChange={(open) => !open && setDissolve(null)}
        title={dissolve ? `Ordner „${folderName(dissolve)}“ auflösen?` : ""}
        description={`Die Dateien und Unterordner wandern eine Ebene nach oben${dissolve && parentOf(dissolve) ? ` in „${folderName(parentOf(dissolve))}“` : ""}. Es wird nichts gelöscht.`}
        confirmLabel="Auflösen"
        onConfirm={() => dissolve && dissolveFolder(dissolve)}
      />

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={(open) => {
          setConfirmDelete(open);
          if (!open) setTimeout(() => setDeleteOne(null), 200);
        }}
        title={deleteTargets.length === 1 ? `„${deleteTargets[0].name}“ löschen?` : `${deleteTargets.length} Dateien löschen?`}
        description={
          selectedInUse > 0
            ? `${selectedInUse === 1 ? "Eine Datei wird" : `${selectedInUse} Dateien werden`} noch verwendet. Diese Stellen zeigen danach kein Bild mehr. Gelöschtes liegt 30 Tage im Papierkorb.`
            : deleteTargets.length === 1
              ? "Die Datei landet im Papierkorb und kann 30 Tage lang wiederhergestellt werden."
              : "Die Dateien landen im Papierkorb und können 30 Tage lang wiederhergestellt werden."
        }
        confirmLabel="Löschen"
        danger
        onConfirm={removeSelected}
      />

      {/* Drop overlay */}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-accent/10 p-8 backdrop-blur-[1px]">
          <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-accent bg-surface px-16 py-12 text-accent shadow-popover">
            <UploadCloud className="size-12" strokeWidth={1.5} />
            <span className="text-lg font-semibold">Zum Hochladen loslassen</span>
          </div>
        </div>
      )}
    </PageContainer>
  );

  if (!canMove && !canDelete) return content;
  return (
    <ContextMenu>
      <ContextMenuTrigger>{content}</ContextMenuTrigger>
      <ContextMenuContent>
        {moveSelection}
        {canMove && <MenuItem icon={FolderPlus} onClick={newFolder}>Neuer Ordner</MenuItem>}
        <MenuItem icon={CheckSquare} disabled={!visible.length} onClick={() => setSelected(new Set(visible.map((i) => i.name)))}>
          Alle auswählen
        </MenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** Entries of a file's menu (right-click and the ⋯ button). */
function MediaActions({
  item,
  canEdit,
  selected,
  onEdit,
  onDuplicate,
  onMove,
  onSelect,
  onDelete,
}: {
  item: MediaItem;
  canEdit: boolean;
  selected: boolean;
  onEdit: () => void;
  onDuplicate: () => void;
  onMove: () => void;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const canUpload = useCan("media.upload");
  const canMove = useCan("media.folders");
  const canDelete = useCan("media.delete");
  return (
    <>
      {canEdit && isEditableMedia(item.name) && (
        <MenuItem icon={SlidersHorizontal} onClick={onEdit}>
          {isVideoFile(item.name) ? "Video bearbeiten" : "Bild bearbeiten"}
        </MenuItem>
      )}
      {canUpload && (
        <MenuItem icon={Copy} onClick={onDuplicate}>
          Duplizieren
        </MenuItem>
      )}
      {canMove && (
        <MenuItem icon={FolderInput} onClick={onMove}>
          Verschieben…
        </MenuItem>
      )}
      <MenuItem
        icon={Link2}
        onClick={() => {
          void navigator.clipboard?.writeText(item.value).then(() => toast.success("Adresse kopiert"));
        }}
      >
        Adresse kopieren
      </MenuItem>
      <MenuItem icon={Download} render={<a href={downloadUrl(item.name)} download={item.name} />}>
        Herunterladen
      </MenuItem>
      {(canDelete || canMove) && (
        <>
          <MenuItem icon={CheckSquare} onClick={onSelect}>
            {selected ? "Auswahl aufheben" : "Auswählen"}
          </MenuItem>
        </>
      )}
      {canDelete && (
        <>
          <MenuSeparator />
          <MenuItem icon={Trash2} danger onClick={onDelete}>
            Löschen
          </MenuItem>
        </>
      )}
    </>
  );
}
