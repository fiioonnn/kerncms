"use client";

import { Tooltip } from "@/components/ui/overlay";
import { useCallback, useId, useState } from "react";
import { Check, Film, Folder, Undo2, ImagePlus, Pencil, Search, Upload, X } from "lucide-react";
import { formatBytes, UploadDialog } from "@/components/actions/common";
import { useOptionalKern } from "@/components/kern/kern-provider";
import { mediaItemByName, useMedia, useMediaFolders } from "@/components/kern/use-media";
import { Button, buttonStyles } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { isImageFile, isVideoFile } from "@/lib/media-types";
import { cn } from "@/lib/utils";
import { collectionColors } from "@/lib/collection-appearance";
import { symbols } from "./folder-symbols";
import { MediaEditor } from "./media-editor";
import { MediaImage } from "./media-image";

type MediaKind = "image" | "video";

const kinds = {
  image: { noun: "Bild", plural: "Bilder", icon: ImagePlus, accept: "image/*", test: isImageFile },
  video: { noun: "Video", plural: "Videos", icon: Film, accept: ".mp4,.webm,.mov", test: isVideoFile },
};

/* ---------- Picker dialog ---------- */

export function MediaPickerDialog({
  open,
  onOpenChange,
  onSelect,
  current,
  kind = "image",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Receives the value to store, e.g. /media/brot.jpg. */
  onSelect: (value: string) => void;
  current?: string;
  kind?: MediaKind;
}) {
  const { noun, plural, accept, test } = kinds[kind];
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | undefined>(current);
  const { items } = useMedia();
  const folders = useMediaFolders();
  const [folder, setFolder] = useState("");
  const permissions = useOptionalKern()?.permissions;
  const canUpload = permissions?.includes("media.upload");
  const uploadFolder = permissions?.includes("media.folders") ? folder : "";
  const prefix = useOptionalKern()?.mediaPrefix ?? "/media/";
  const q = query.trim().toLowerCase();
  const parent = (path: string) => path.split("/").slice(0, -1).join("/");
  const visibleFolders = (folders ?? []).filter(({ path }) =>
    q ? path.toLowerCase().includes(q) : parent(path) === folder);
  function openFolder(path: string) {
    setFolder(path);
    setQuery("");
    setSelected(undefined);
  }
  const files = (items ?? []).filter(
    (f) => test(f.name) && (!q ? f.folder === folder : f.name.toLowerCase().includes(q) || f.alt.toLowerCase().includes(q) || f.tags.some((t) => t.toLowerCase().includes(q))),
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (next) setSelected(current);
        else openFolder("");
      }}
    >
      <DialogContent
        title={`${noun} wählen`}
        description={canUpload ? `Aus der Mediathek wählen oder ein neues ${noun} hochladen.` : "Aus der Mediathek wählen."}
        size="xl"
        footer={
          <>
            {canUpload && <UploadDialog
              accept={accept}
              folder={uploadFolder}
              triggerClassName={buttonStyles({ variant: "ghost", className: "mr-auto" })}
              trigger={
                <>
                  <Upload />
                  Neues {noun} hochladen
                </>
              }
              onUploaded={(names) => {
                openFolder(uploadFolder);
                const item = names[0];
                if (item) setSelected(mediaItemByName(item)?.value ?? prefix + item);
              }}
            />}
            <DialogClose className={buttonStyles({ variant: "secondary" })}>Abbrechen</DialogClose>
            <DialogClose className={buttonStyles()} disabled={!selected} onClick={() => selected && onSelect(selected)}>
              Auswählen
            </DialogClose>
          </>
        }
      >
        <label className="mb-5 flex h-11 items-center gap-2.5 rounded-xl border border-border-strong px-3.5 text-muted focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15">
          <Search className="size-5" strokeWidth={1.75} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Medien durchsuchen"
            placeholder="Ordner, Dateiname, Alt-Text oder Schlagwort…"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted"
          />
        </label>
        {folder && !q && <p className="mb-3 truncate text-sm font-medium">{folder.split("/").join(" › ")}</p>}
        {((folder && !q) || visibleFolders.length > 0) && (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {folder && !q && (
              <Button type="button" variant="secondary" className="justify-start" onClick={() => openFolder(parent(folder))}>
                <Undo2 /> Zurück
              </Button>
            )}
            {visibleFolders.map(({ path, icon, color }) => {
              const Icon = symbols[icon as keyof typeof symbols] ?? Folder;
              return (
                <button key={path} type="button" title={path} onClick={() => openFolder(path)}
                  className="flex min-w-0 items-center gap-2 rounded-xl border border-border p-2 text-sm font-medium transition-colors hover:bg-subtle focus-visible:outline-accent">
                  <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", collectionColors[color as keyof typeof collectionColors] ?? collectionColors.Blau)}>
                    <Icon className="size-4" strokeWidth={1.75} />
                  </span>
                  <span className="truncate">{q ? path : path.split("/").at(-1)}</span>
                </button>
              );
            })}
          </div>
        )}
        {items === null ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="aspect-[4/3] w-full rounded-xl" />
            ))}
          </div>
        ) : files.length === 0 ? (
          !visibleFolders.length && <p className="py-16 text-center text-[15px] text-muted">{q ? `Keine ${plural} gefunden` : folder ? `Keine ${plural} in diesem Ordner` : `Noch keine ${plural} hochgeladen`}</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {files.map((file) => {
              const isSelected = selected === file.value;
              return (
                <button
                  key={file.name}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelected(file.value)}
                  onDoubleClick={() => {
                    onSelect(file.value);
                    onOpenChange(false);
                  }}
                  className={cn(
                    "relative flex flex-col overflow-hidden rounded-xl border text-left transition-shadow outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
                    isSelected ? "border-accent ring-4 ring-accent/20" : "border-border hover:shadow-popover",
                  )}
                >
                  <MediaImage value={file.value} alt={file.alt} focusX={file.focusX} focusY={file.focusY} className="aspect-[4/3] w-full" />
                  <span className="flex w-full flex-col px-3 py-2">
                    {q && file.folder && <span className="truncate text-xs text-muted">{file.folder}</span>}
                    <span className="truncate text-sm font-medium">{file.name}</span>
                    <span className="text-xs text-muted">
                      {file.width && file.height ? `${file.width} × ${file.height} · ` : ""}
                      {formatBytes(file.size)}
                    </span>
                  </span>
                  {isSelected && (
                    <span className="absolute top-2 right-2 flex size-7 items-center justify-center rounded-full bg-accent text-white">
                      <Check className="size-4" strokeWidth={3} aria-hidden />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Image and video field (thumbnail + choose / edit / remove) ---------- */

type MediaFieldProps = {
  label: string;
  description?: string;
  defaultValue?: string;
  /** Controlled value; the field is controlled whenever `onChange` is passed (undefined = no file). */
  value?: string;
  onChange?: (value: string | undefined) => void;
  aspect?: string;
};

export function ImageField(props: MediaFieldProps) {
  return <MediaField kind="image" {...props} />;
}

export function VideoField(props: MediaFieldProps) {
  return <MediaField kind="video" {...props} />;
}

function MediaField({
  kind,
  label,
  description,
  defaultValue,
  value: controlledValue,
  onChange,
  aspect = "aspect-[16/9]",
}: MediaFieldProps & { kind: MediaKind }) {
  const { noun, icon: Icon } = kinds[kind];
  const [innerValue, setInnerValue] = useState<string | undefined>(defaultValue);
  const controlled = onChange !== undefined;
  const value = controlled ? controlledValue : innerValue;
  const setValue = (next: string | undefined) => {
    if (!controlled) setInnerValue(next);
    onChange?.(next);
  };
  const id = useId();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const { items } = useMedia();
  const kern = useOptionalKern();
  const item = items?.find((f) => f.value === value);
  const fileName = value?.split("/").pop() ?? "";
  // A value whose file does not exist (e.g. /og-image.jpg never added) shows the empty state; the value stays until something is picked.
  const [missing, setMissing] = useState<string | null>(null);
  const onMissing = useCallback(() => setMissing(value ?? null), [value]);

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex flex-col gap-2">
      <span id={`${id}-label`} className="text-[15px] font-medium">
        {label}
      </span>
      {value && missing !== value ? (
        <div className="@container overflow-hidden rounded-xl border border-border-strong">
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            aria-label={`${noun} ändern: ${fileName}`}
            className={cn("block w-full outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset", aspect)}
          >
            <MediaImage value={value} alt={item?.alt} focusX={item?.focusX} focusY={item?.focusY} className="size-full" onMissing={onMissing} />
          </button>
          {/* In a narrow sidebar the buttons wrap below the file name instead of squeezing it. */}
          <div className="flex flex-wrap items-center justify-end gap-1 border-t border-border p-1.5 pl-3">
            <span title={fileName} className="min-w-0 basis-full truncate px-1 pt-1 text-sm text-muted @lg:flex-1 @lg:p-0">{fileName}</span>
            {item && kern?.permissions.includes("media.edit") && (
              <Button variant="ghost" size="sm" onClick={() => setEditorOpen(true)}>
                <Pencil />
                Bearbeiten
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setPickerOpen(true)}>
              Ändern
            </Button>
            <Tooltip label={`${noun} entfernen`}>
              <Button variant="ghost" size="sm" aria-label={`${noun} entfernen`} onClick={() => setValue(undefined)}>
                <X />
              </Button>
            </Tooltip>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className={cn(
            "flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border-strong text-muted transition-colors outline-none hover:border-accent hover:text-accent focus-visible:border-accent focus-visible:text-accent focus-visible:ring-4 focus-visible:ring-accent/15",
            aspect,
          )}
        >
          <Icon className="size-7" strokeWidth={1.75} aria-hidden />
          <span className="text-[15px] font-medium">{noun} wählen</span>
        </button>
      )}
      {description && <p className="text-sm text-muted">{description}</p>}

      <MediaPickerDialog open={pickerOpen} onOpenChange={setPickerOpen} onSelect={setValue} current={value} kind={kind} />
      {item && (
        <MediaEditor
          item={item}
          open={editorOpen}
          onOpenChange={setEditorOpen}
          onSaved={(saved) => saved.value !== value && setValue(saved.value)}
        />
      )}
    </div>
  );
}
