"use client";

import { downloadUrl } from "./media-download";
import { Tooltip } from "@/components/ui/overlay";
import { useState, useTransition } from "react";
import { Download, Link2, Loader2, Save, Trash2, RotateCcw } from "lucide-react";
import { formatBytes } from "@/components/actions/common";
import { describeFile } from "@/components/actions/publish";
import { useKern } from "@/components/kern/kern-provider";
import { reloadMedia } from "@/components/kern/use-media";
import { MediaEditor } from "@/components/media/media-editor";
import { Button, buttonStyles } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/display";
import { Description, Field, Input, Label, Textarea } from "@/components/ui/field";
import { TagInput } from "@/components/ui/tag-input";
import { toast } from "@/components/ui/toast";
import type { MediaItem } from "@/lib/kern-types";
import { isEditableMedia } from "@/lib/media-types";
import { formatWhen } from "@/lib/admin-format";
import { deleteMedia, saveMediaMeta } from "@/server/actions/media";
import { MediaThumb } from "./media-library";

export function MediaDetails({
  item,
  canEdit,
  open,
  onOpenChange,
  startEditing,
  tagSuggestions,
}: {
  item: MediaItem;
  /** Tags used on other files. */
  tagSuggestions: string[];
  canEdit: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  startEditing: boolean;
}) {
  const kern = useKern();
  const [alt, setAlt] = useState(item.alt);
  const [caption, setCaption] = useState(item.caption);
  const [tags, setTags] = useState(item.tags);
  const [tagVersion, setTagVersion] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();
  const isImage = item.type.startsWith("image/");
  const isVideo = item.type.startsWith("video/");
  const captionLabel = isVideo ? "Beschriftung" : "Bildunterschrift";
  const dirty =
    alt !== item.alt || caption !== item.caption || tags.join("|") !== item.tags.join("|");

  function save() {
    startTransition(async () => {
      const result = await saveMediaMeta(item.name, { alt, caption, tags });
      if (!result.ok) {
        toast.error("Nicht gespeichert", { description: result.error });
        return;
      }
      await reloadMedia();
      toast.success("Gespeichert");
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteMedia([item.name]);
      if (!result.ok) {
        toast.error("Löschen fehlgeschlagen", { description: result.error });
        return;
      }
      onOpenChange(false);
      await reloadMedia();
      toast.success(`„${item.name}“ gelöscht`, { description: "Im Papierkorb noch 30 Tage wiederherstellbar." });
    });
  }

  const inEditor = canEdit && isEditableMedia(item.name);
  function resetDetails() {
    setAlt(item.alt);
    setCaption(item.caption);
    setTags(item.tags);
    setTagVersion((v) => v + 1);
  }

  const deleteAction = kern.permissions.includes("media.delete") && (
    <Tooltip label="Löschen">
      <Button variant="ghost" className="text-danger hover:bg-danger-soft" size="icon" aria-label="Löschen"
        onClick={() => setConfirmDelete(true)} disabled={pending}>
        <Trash2 strokeWidth={1.75} />
      </Button>
    </Tooltip>
  );
  const download = (
    <Tooltip label="Herunterladen">
      <a href={downloadUrl(item.name)} download={item.name} aria-label="Herunterladen" className={buttonStyles({ variant: "ghost", size: "icon" })}>
        <Download strokeWidth={1.75} />
      </a>
    </Tooltip>
  );
  const actions = (
    <>
      {canEdit && (
        <Tooltip label="Zurücksetzen">
          <Button variant="ghost" size="icon" aria-label="Zurücksetzen" disabled={!dirty || pending} onClick={resetDetails}>
            <RotateCcw strokeWidth={1.75} />
          </Button>
        </Tooltip>
      )}
      {deleteAction}
      {canEdit ? (
        <Button onClick={save} disabled={!dirty || pending} className="max-sm:gap-2 max-sm:px-3">
          {pending ? <Loader2 className="animate-spin" /> : <Save className="max-sm:hidden" strokeWidth={1.75} />}
          Speichern
        </Button>
      ) : (
        <DialogClose className={buttonStyles()}>Schließen</DialogClose>
      )}
    </>
  );
  const details = (
    <div className="flex min-w-0 flex-col gap-3">
      {canEdit ? (
        <>
          <Field>
            <Label>Alternativtext</Label>
            <Input value={alt} onChange={(e) => setAlt(e.target.value)} disabled={!canEdit} />
            <Description>Beschreibt {isVideo ? "das Video" : "das Bild"} für Screenreader und Suchmaschinen.</Description>
          </Field>
          <Field>
            <Label>{captionLabel}</Label>
            <Textarea rows={2} value={caption} onChange={(e) => setCaption(e.target.value)} disabled={!canEdit} />
          </Field>
          <TagInput key={tagVersion} label="Schlagwörter" defaultValue={tags} suggestions={tagSuggestions} onValueChange={setTags} />
        </>
      ) : (
        <dl className="space-y-2 text-sm [overflow-wrap:anywhere]">
          <div><dt className="text-muted">Dateityp</dt><dd>{item.type}</dd></div>
          {item.alt && <div><dt className="text-muted">Alternativtext</dt><dd>{item.alt}</dd></div>}
          {item.caption && <div><dt className="text-muted">{captionLabel}</dt><dd>{item.caption}</dd></div>}
          {item.tags.length > 0 && (
            <div>
              <dt className="text-muted">Schlagwörter</dt>
              <dd className="mt-1 flex flex-wrap gap-1">{item.tags.map((t) => <Badge key={t}>{t}</Badge>)}</dd>
            </div>
          )}
        </dl>
      )}
      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <span className="text-[15px] font-medium">Verwendet in</span>
        {item.usedIn.length === 0 ? (
          <span className="text-sm text-muted">Noch nicht verwendet.</span>
        ) : (
          <ul className="flex flex-col gap-1">
            {item.usedIn.map((file) => {
              const d = describeFile(file, kern);
              return (
                <li key={file} className="flex items-center justify-between gap-3 rounded-lg bg-subtle px-3 py-2 text-[15px]" title={file}>
                  <span className="truncate">{d.label}</span>
                  <span className="shrink-0 text-sm text-muted">{d.kind}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <span className="text-[15px] font-medium">Pfad auf der Website</span>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg bg-subtle px-3 py-2 font-mono text-sm">{item.value}</code>
          <Tooltip label="Pfad kopieren">
            <Button
              variant="secondary"
              size="sm"
              aria-label="Pfad kopieren"
              onClick={() => {
                void navigator.clipboard?.writeText(item.value);
                toast.success("Pfad kopiert");
              }}
            >
              <Link2 />
            </Button>
          </Tooltip>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {inEditor ? (
        <MediaEditor
          item={item}
          open={open}
          onOpenChange={onOpenChange}
          startWithDetails={!startEditing}
          detailActions={<>{download}{actions}</>}
          deleteAction={deleteAction}
          details={
            <>
              <p className="text-sm text-muted">Geändert {formatWhen(item.updatedAt)}</p>
              {details}
            </>
          }
        />
      ) : (
        <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
          <DialogContent
            title={<span className="flex items-center gap-2"><span className="truncate">{item.name}</span>{download}</span>}
            description={[item.width && item.height ? `${item.width} × ${item.height} px` : null, formatBytes(item.size), `geändert ${formatWhen(item.updatedAt)}`]
              .filter(Boolean)
              .join(" · ")}
            size="lg"
            footer={actions}
          >
            <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
              <div className="flex min-w-0 justify-center self-start overflow-hidden rounded-xl border border-border bg-subtle">
                {isVideo ? (
                  <video src={item.src} aria-label={alt || item.name} controls playsInline preload="metadata" className="max-h-[52vh] w-full bg-black" />
                ) : !isImage ? (
                  <MediaThumb item={item} className="aspect-[4/3] w-full" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- original media preview
                  <img src={item.src} alt={alt} draggable={false} className="max-h-[52vh] w-full object-contain" />
                )}
              </div>

              {details}
            </div>
          </DialogContent>
        </Dialog>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`„${item.name}“ löschen?`}
        description={
          item.usedIn.length > 0
            ? `Die Datei wird noch an ${item.usedIn.length} ${item.usedIn.length === 1 ? "Stelle" : "Stellen"} verwendet, dort fehlt sie danach. Sie liegt 30 Tage im Papierkorb.`
            : "Die Datei landet im Papierkorb und kann 30 Tage lang wiederhergestellt werden."
        }
        confirmLabel="Löschen"
        danger
        onConfirm={remove}
      />
    </>
  );
}
