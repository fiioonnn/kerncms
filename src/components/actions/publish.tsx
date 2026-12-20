"use client";

import { usePublicationCheck } from "./publication-check";
import { mayPublish } from "@/lib/permissions";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Check, ChevronDown, CloudUpload, RotateCw, Loader2, Send } from "lucide-react";
import { PendingComparison } from "@/components/history/pending-comparison";
import { useKern } from "@/components/kern/kern-provider";
import { pendingFiles, refreshStatus, useStatus } from "@/components/history/use-status";
import { Button, buttonStyles, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Description, Field, Input, Label, Textarea } from "@/components/ui/field";
import { Tooltip } from "@/components/ui/overlay";
import { toast } from "@/components/ui/toast";
import type { KernClientData } from "@/components/kern/kern-provider";
import { discardAllChanges, publish, requestApproval } from "@/server/actions/site";
import { cn } from "@/lib/utils";

const kindLabels = { A: "Neu", M: "Geändert", D: "Gelöscht", R: "Umbenannt", U: "Nicht gespeichert" } as const;

/** Plain-language name for a changed repository file. */
export function describeFile(file: string, kern: Pick<KernClientData, "config" | "pages"> | null) {
  const base = file.split("/").pop() ?? file;
  if (!kern) return { label: base, kind: "Datei" };
  const { config, pages } = kern;
  const under = (dir: string) => file.startsWith(dir.replace(/\/$/, "") + "/");
  if (under(config.pages.path)) {
    const name = base.replace(/\.json$/, "");
    return { label: pages.find((p) => p.name === name)?.title ?? name, kind: "Seite" };
  }
  for (const c of config.collections) {
    if (under(c.path)) return { label: base.replace(/\.(md|json)$/, ""), kind: c.singular };
  }
  const global = config.globals.find((g) => g.path === file);
  if (global) return { label: global.label, kind: "Informationen" };
  if (under(config.media.dir)) return { label: base, kind: "Medien" };
  if (config.redirects === file) return { label: "Weiterleitungen", kind: "Einstellungen" };
  if (base === "kern.config.yaml") return { label: "Konfiguration", kind: "Einstellungen" };
  return { label: base, kind: "Datei" };
}

/**
 * "Veröffentlichen": lists the pending files and asks for a message, then publishes.
 * When the site requires approval and the user is an editor, it sends a request instead.
 */
export function PublishButton({
  retry,
  label,
  variant = "primary",
  size = "md",
  className,
  showDone,
  showCount,
}: {
  retry?: { id: string; message: string };
  label?: string;
  /** With nothing to publish, show a quiet "Veröffentlicht ✓" instead of a disabled button. */
  showDone?: boolean;
  showCount?: boolean;
  /** @deprecated The count now comes from /api/status. */
  changes?: number;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}) {
  const kern = useKern();
  const router = useRouter();
  const status = useStatus();
  const files = pendingFiles(status);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(retry?.message ?? "");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const needsApproval = !mayPublish(kern, kern.site.requireApproval);
  const check = usePublicationCheck(open && !needsApproval ? kern.site.id : null);
  const canPublish = !needsApproval || kern.permissions.includes("approval.request");
  const running = status?.deploy?.status === "running";
  const buttonLabel = label ?? (needsApproval ? "Zur Freigabe senden" : "Veröffentlichen");

  if (!canPublish || (retry && needsApproval)) return null;

  if (running) {
    return (
      <button type="button" disabled className={buttonStyles({ variant, size, className: cn(className, "disabled:opacity-70") })}>
        <Loader2 className="animate-spin" />
        <span className="@max-3xl/topbar:sr-only">Wird veröffentlicht…</span>
      </button>
    );
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = needsApproval
        ? await requestApproval({ title: message, note })
        : await publish(message, check.live, retry?.id);
      if (!result.ok) {
        if (!needsApproval) check.retry();
        setError(result.error);
        return;
      }
      setOpen(false);
      setMessage("");
      setNote("");
      toast.success(needsApproval ? "Zur Freigabe gesendet" : "Veröffentlichung gestartet", {
        description: needsApproval ? "Deine Änderungen warten auf Prüfung." : "Die Website wird jetzt gebaut.",
      });
      void refreshStatus();
      router.refresh();
    });
  }

  const count = files.length;
  const showBadge = showCount && count > 0;
  const actionLabel = showBadge ? `${buttonLabel} · ${count === 1 ? "1 offene Änderung" : `${count} offene Änderungen`}` : buttonLabel;

  if (showDone && !retry && status !== null && count === 0) {
    return (
      <span
        role="status"
        className={buttonStyles({
          variant: "secondary",
          size,
          className: cn(className, "pointer-events-none border-success/30 bg-success-soft text-success"),
        })}
      >
        <Check />
        Veröffentlicht
      </span>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (next) void refreshStatus();
        else setError(null);
      }}
    >
      <Tooltip label={!retry && status !== null && count === 0 ? "Keine offenen Änderungen" : actionLabel}>
        <Button
          variant={variant}
          size={size}
          className={cn(className, showBadge && "relative")}
          aria-label={actionLabel}
          disabled={!retry && status !== null && count === 0}
          onClick={() => { check.retry(); setOpen(true); }}
        >
          {retry ? <RotateCw /> : needsApproval ? <Send /> : <CloudUpload strokeWidth={1.75} aria-hidden />}
          <span className={retry ? undefined : "@max-3xl/topbar:sr-only"}>{buttonLabel}</span>
          {showBadge && (
            <span
              aria-hidden
              className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1.5 text-xs font-semibold text-accent tabular-nums @max-3xl/topbar:absolute @max-3xl/topbar:-top-1 @max-3xl/topbar:-right-1 @max-3xl/topbar:ring-1 @max-3xl/topbar:ring-accent"
            >
              {count}
            </span>
          )}
        </Button>
      </Tooltip>
      <DialogContent
        size="xl"
        initialFocus={false}
        title={retry ? "Veröffentlichung erneut versuchen" : needsApproval ? "Zur Freigabe senden" : count === 1 ? "1 Änderung veröffentlichen" : `${count} Änderungen veröffentlichen`}
        description={
          needsApproval
            ? "Ein Admin prüft die Änderungen und stellt sie live."
            : "Vergleiche die Live-Version mit deinem Entwurf."
        }
        footer={
          <>
            <DialogClose className={buttonStyles({ variant: "secondary" })} disabled={pending}>
              Abbrechen
            </DialogClose>
            <Button onClick={submit} disabled={pending || check.blocked || (!retry && count === 0)}>
              {pending && <Loader2 className="animate-spin" />}
              {needsApproval ? "Senden" : check.incoming ? "Übernehmen und veröffentlichen" : "Jetzt veröffentlichen"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <div className="h-[clamp(10rem,40dvh,26rem)] shrink-0 overflow-y-auto overscroll-contain rounded-xl border border-border [scrollbar-gutter:stable]">
            {check.notice}
            {count ? <PendingList files={files} max={count} preview /> : <p className="p-4 text-sm text-muted">Der letzte Stand wird erneut mit Git abgeglichen.</p>}
          </div>
          <Field>
            <Label>{needsApproval ? "Titel" : "Beschreibung der Änderungen"}</Label>
            <Input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={120} />
            <Description>Erscheint im Verlauf. Optional.</Description>
          </Field>
          {needsApproval && (
            <Field>
              <Label>Hinweis für die Prüfung</Label>
              <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          )}
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[15px] text-danger">
              {error}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Compact list of pending files with what kind of content they are. */
export function PendingList({ files, max = 8, preview = false }: { preview?: boolean; files: { file: string; kind: keyof typeof kindLabels }[]; max?: number }) {
  const { site } = useKern();
  const [showAll, setShowAll] = useState(false);
  if (files.length === 0) return <p className="text-[15px] text-muted">Keine offenen Änderungen.</p>;
  return (
    <ul className={cn("flex min-w-0 flex-col gap-1 p-1.5", !preview && "rounded-xl border border-border")}>
      {files.slice(0, showAll ? files.length : max).map(({ file, kind }, index) => (
        <PendingRow initiallyOpen={preview && index === 0} key={`${site.id}:${file}:${kind}`} file={file} kind={kind} />
      ))}
      {files.length > max && (
        <li>
          <button type="button" className="px-3 py-2 text-sm font-medium text-accent hover:underline" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Weniger anzeigen" : `${files.length - max} weitere anzeigen`}
          </button>
        </li>
      )}
    </ul>
  );
}

function PendingRow({ file, kind, initiallyOpen }: { initiallyOpen: boolean; file: string; kind: keyof typeof kindLabels }) {
  const kern = useKern();
  const [expanded, setExpanded] = useState(initiallyOpen);
  const id = useId();
  const description = describeFile(file, kern);
  return (
    <li>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-subtle focus-visible:outline-accent aria-expanded:bg-subtle sm:gap-3 sm:px-3"
      >
        <span className={cn("size-2 shrink-0 rounded-full", kind === "D" ? "bg-danger" : kind === "A" ? "bg-success" : "bg-warning")} />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-[15px] font-medium [overflow-wrap:anywhere]">{description.label}</span>
          <span className="text-sm text-muted">{description.kind} · {kindLabels[kind]}</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", expanded && "rotate-180")} />
      </button>
      <div id={id} hidden={!expanded}>
        {expanded && <PendingComparison site={kern.site.id} file={file} />}
      </div>
    </li>
  );
}

/** Resets the draft to the live site (admins only). */
export function DiscardButton({ className }: { className?: string }) {
  const kern = useKern();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (!kern.permissions.includes("draft.clear")) return null;
  return (
    <ConfirmDialog
      trigger={pending ? "Wird verworfen…" : "Verwerfen"}
      triggerClassName={buttonStyles({ variant: "secondary", className })}
      title="Alle Änderungen verwerfen?"
      description="Der Entwurf wird auf den veröffentlichten Stand zurückgesetzt. Das lässt sich nicht rückgängig machen."
      confirmLabel="Verwerfen"
      danger
      onConfirm={() =>
        startTransition(async () => {
          const result = await discardAllChanges();
          if (!result.ok) toast.error("Verwerfen fehlgeschlagen", { description: result.error });
          else {
            toast.success("Änderungen verworfen");
            void refreshStatus();
            router.refresh();
          }
        })
      }
    />
  );
}
