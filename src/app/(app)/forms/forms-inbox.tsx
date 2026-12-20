"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, ArchiveRestore, ChevronRight, BellOff, EllipsisVertical, CircleAlert, CircleCheck, Download, Inbox, Loader2, MailOpen, RefreshCw, Reply, Settings2, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { refreshStatus, useStatus } from "@/components/history/use-status";
import { useCan, useKern } from "@/components/kern/kern-provider";
import { TopbarTitle } from "@/components/layout/topbar-slot";
import { PageContainer } from "@/components/layout/page-container";
import { Button, buttonStyles } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Card, Table, Td, Th } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/empty-state";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Tabs } from "@base-ui/react/tabs";
import { toast } from "@/components/ui/toast";
import type { FormDef } from "@/lib/kern-types";
import { formatWhen } from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import { loadSubmissions, resendSubmissionMail, type FormSettingsInput } from "@/server/actions/forms";
import { deleteSubmissions, updateSubmissions } from "@/server/actions/site";
import { Tooltip } from "@/components/ui/overlay";
import { cleanLabel, displayValue, replyMailto } from "@/lib/form-template";

type Submission = {
  id: string;
  form: string;
  data: Record<string, string>;
  page: string | null;
  read: boolean;
  archived: boolean;
  spam: boolean;
  spamReason: string | null;
  mailStatus: "sent" | "failed" | "off" | null;
  mailError: string | null;
  mailedAt: string | null;
  createdAt: string;
};

/** Who sent it and what it is about, guessed from the form's fields. */
function summarize(s: Submission, form: FormDef | undefined) {
  const fields = form?.fields ?? [];
  const value = (name?: string) => (name ? (s.data[name] ?? "").trim() : "");
  const email = value(fields.find((f) => f.type === "email")?.name) || value("email");
  const name = value("name") || value(fields.find((f) => f.type === "text" && /name/i.test(f.name))?.name);
  const subjectField = fields.find((f) => /betreff|subject|thema/i.test(f.name));
  const textField = fields.find((f) => f.type === "textarea") ?? fields.find((f) => f.name === "message" || f.name === "nachricht");
  const subject = value(subjectField?.name) || value(textField?.name).replace(/\s+/g, " ").slice(0, 80) || form?.label || s.form;
  return { sender: name || email || "Unbekannt", email, subject };
}

export function FormsInbox({
  forms,
  initial,
  canConfigure,
}: {
  forms: FormDef[];
  initial: Submission[];
  canConfigure: boolean;
}) {
  const kern = useKern();
  const [items, setItems] = useState(initial);
  const selectedKey = useSearchParams().get("form");
  const selected = forms.find((form) => form.key === selectedKey);
  const formKey = selected?.key ?? null;
  const router = useRouter();
  const folder = useSearchParams().get("tab");
  const tab = folder === "spam" || folder === "archive" ? folder : "inbox";
  function filters(key: string | null, current: string) {
    const query = new URLSearchParams();
    if (key) query.set("form", key);
    if (current !== "inbox") query.set("tab", current);
    return query.size ? "?" + query : "";
  }
  const [confirmSpamOpen, setConfirmSpamOpen] = useState(false);
  const [, startTransition] = useTransition();
  const [reloading, setReloading] = useState(false);
  const status = useStatus();

  // Share one request between the timer, status changes and manual refresh.
  const loading = useRef<ReturnType<typeof loadSubmissions> | null>(null);
  const revision = useRef(0);
  const reload = useCallback(async (manual = false) => {
    if (!manual && (document.hidden || loading.current)) return;
    if (manual) setReloading(true);
    const started = revision.current;
    try {
      loading.current ??= loadSubmissions();
      const result = await loading.current;
      if (result.ok) {
        if (started === revision.current) setItems(result.data);
      } else if (manual) toast.error("Nicht aktualisiert", { description: result.error });
    } catch {
      if (manual) toast.error("Nachrichten konnten nicht geladen werden.");
    } finally {
      loading.current = null;
      if (manual) setReloading(false);
    }
  }, []);
  const formsUnread = status?.formsUnread;
  const lastUnread = useRef(formsUnread);
  useEffect(() => {
    if (formsUnread !== undefined && lastUnread.current !== undefined && formsUnread > lastUnread.current) void reload();
    lastUnread.current = formsUnread;
  }, [formsUnread, reload]);
  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && void reload();
    const timer = setInterval(tick, 15_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [reload]);

  const formOf = (key: string) => forms.find((f) => f.key === key);
  const inForm = items.filter((s) => !formKey || s.form === formKey);
  const inbox = inForm.filter((s) => !s.archived && !s.spam);
  const archive = inForm.filter((s) => s.archived && !s.spam);
  const spam = inForm.filter((s) => s.spam);
  const unread = (key?: string | null) => items.filter((s) => !s.archived && !s.spam && !s.read && (!key || s.form === key)).length;

  function remove(ids: string[]) {
    revision.current++;
    const before = items;
    setItems((list) => list.filter((s) => !ids.includes(s.id)));
    startTransition(async () => {
      const result = await deleteSubmissions(ids);
      if (!result.ok) {
        setItems(before);
        toast.error("Löschen fehlgeschlagen", { description: result.error });
        return;
      }
      toast.success(ids.length === 1 ? "Nachricht gelöscht" : `${ids.length} Nachrichten gelöscht`);
      void refreshStatus();
    });
  }

  function openSubmission(id: string) {
    router.push(`/forms/${id}${filters(formKey, tab)}`);
  }

  if (forms.length === 0) {
    return (
      <PageContainer>
        <Card>
          <EmptyState
            icon={Inbox}
            title="Keine Formulare eingerichtet"
            description="Formulare werden in der kern.config.yaml der Website unter „forms“ beschrieben. Danach erscheinen hier ihre Nachrichten."
          />
        </Card>
      </PageContainer>
    );
  }

  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.form, (counts.get(item.form) ?? 0) + 1);
  const exportForms = formKey ? forms.filter((f) => f.key === formKey) : forms;

  return (
    <PageContainer>
      <Tabs.Root value={tab} onValueChange={(v) => router.replace("/forms" + filters(formKey, String(v)), { scroll: false })}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs.List aria-label="Nachrichtenordner" className="flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1">
            {([
              ["inbox", "Posteingang", Inbox, unread(formKey)],
              ["archive", "Archiv", Archive, archive.length],
              ["spam", "Spam", ShieldAlert, spam.length],
            ] as const).map(([key, label, Icon, count]) => (
              <Tabs.Tab key={key} value={key}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted hover:bg-subtle focus-visible:outline-accent focus-visible:-outline-offset-2 data-active:bg-accent-soft data-active:text-accent sm:px-4">
                <Icon className="hidden size-4 sm:block" strokeWidth={1.75} />
                {label}
                {count > 0 && <span className="rounded-full bg-subtle px-1.5 text-xs tabular-nums">{count}</span>}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          <div className="ml-auto flex max-w-full items-center gap-2">
            <Select
              aria-label="Formular auswählen"
              className="min-w-0 w-64 [&>button:hover]:bg-subtle [&>button:hover]:border-border-strong [&>button]:cursor-pointer"
              items={[
                { value: "", label: "Alle Formulare", count: items.length },
                ...forms.map(f => ({ value: f.key, label: f.label, count: counts.get(f.key) ?? 0 })),
              ]}
              value={formKey ?? ""}
              onValueChange={key => router.push("/forms" + filters(key, tab), { scroll: false })}
            />
            <Menu>
              <Tooltip label="Mehr">
                <MenuTrigger aria-label="Mehr" className={buttonStyles({ variant: "secondary", size: "icon", className: "shrink-0" })}>
                  <EllipsisVertical />
                </MenuTrigger>
              </Tooltip>
              <MenuContent className="max-h-[70vh] overflow-y-auto">
                {kern.permissions.includes("forms.export") && exportForms.map(f => (
                  <MenuItem key={f.key} icon={Download} render={<a href={`/api/forms/export?form=${encodeURIComponent(f.key)}`} />}>
                    {exportForms.length === 1 ? "CSV-Export" : `CSV-Export · ${f.label}`}
                  </MenuItem>
                ))}
                <MenuItem icon={RefreshCw} disabled={reloading} onClick={() => void reload(true)}>
                  Aktualisieren
                </MenuItem>
                {canConfigure && (
                  <MenuItem icon={Settings2} render={<Link href={`/settings?tab=forms${formKey ? `#form-${formKey}` : ""}`} />}>
                    E-Mail-Einstellungen
                  </MenuItem>
                )}
              </MenuContent>
            </Menu>
          </div>
        </div>
          <Tabs.Panel value="inbox" className="pt-5">
            <Card>
              {inbox.length ? (
                <SubmissionTable rows={inbox} showForm={!formKey} formOf={formOf} onOpen={openSubmission} />
              ) : items.length === 0 ? (
                <EmptyState
                  icon={Inbox}
                  title="Noch keine Nachrichten"
                  description="Sobald jemand das Formular auf deiner Website ausfüllt, erscheint die Nachricht hier."
                />
              ) : (
                <EmptyState icon={Inbox} title="Keine Nachrichten" description="Neue Einsendungen erscheinen hier automatisch." />
              )}
            </Card>
          </Tabs.Panel>
          <Tabs.Panel value="archive" className="pt-5">
            <Card>
              {archive.length ? (
                <SubmissionTable rows={archive} showForm={!formKey} formOf={formOf} onOpen={openSubmission} />
              ) : (
                <EmptyState icon={Archive} title="Archiv ist leer" description="Erledigte Nachrichten kannst du archivieren, damit der Posteingang übersichtlich bleibt." />
              )}
            </Card>
          </Tabs.Panel>
          <Tabs.Panel value="spam" className="pt-5">
            <Card>
              {spam.length ? (
                <>
                  <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3">
                    <p className="min-w-0 flex-1 text-sm text-muted">Hier landen verdächtige Nachrichten, ohne E-Mail-Benachrichtigung.</p>
                    {kern.permissions.includes("forms.delete") && <Button variant="ghost" size="sm" className="text-danger hover:bg-danger-soft" onClick={() => setConfirmSpamOpen(true)}>
                      <Trash2 />
                      Alle löschen
                    </Button>}
                  </div>
                  <SubmissionTable rows={spam} showForm={!formKey} formOf={formOf} onOpen={openSubmission} />
                </>
              ) : (
                <EmptyState
                  icon={ShieldCheck}
                  title="Kein Spam"
                  description="Verdächtige Nachrichten landen hier statt im Posteingang, zum Beispiel solche mit vielen Links oder von Bots, die das Formular automatisch ausfüllen."
                />
              )}
            </Card>
          </Tabs.Panel>
      </Tabs.Root>

      <ConfirmDialog
        open={confirmSpamOpen}
        onOpenChange={setConfirmSpamOpen}
        title={`${spam.length === 1 ? "Eine Spam-Nachricht" : `${spam.length} Spam-Nachrichten`} löschen?`}
        description="Sie werden endgültig gelöscht. Das lässt sich nicht rückgängig machen."
        confirmLabel="Löschen"
        danger
        onConfirm={() => remove(spam.map((s) => s.id))}
      />
    </PageContainer>
  );
}

function SubmissionTable({
  rows,
  showForm,
  formOf,
  onOpen,
}: {
  rows: Submission[];
  showForm: boolean;
  formOf: (key: string) => FormDef | undefined;
  onOpen: (id: string) => void;
}) {
  // The table adapts to its own width (container query), not the window: wide shows every
  // column, medium drops "Formular", narrow becomes a two-line list.
  return (
    <div className="@container">
      <Table className="table-fixed">
        <thead>
          <tr>
            <Th className="w-10 pr-0" aria-label="Gelesen" />
            <Th className="@xl:w-48 @4xl:w-60">Absender</Th>
            <Th className="hidden @xl:table-cell">Betreff</Th>
            {showForm && <Th className="hidden w-44 @4xl:table-cell">Formular</Th>}
            <Th className="hidden w-36 @xl:table-cell @4xl:w-40">Eingegangen</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const form = formOf(row.form);
            const { sender, email, subject } = summarize(row, form);
            return (
              <tr key={row.id} onClick={() => onOpen(row.id)} className="cursor-pointer transition-colors hover:bg-subtle/50">
                <Td className="pr-0">
                  <span className={cn("block size-2.5 rounded-full", row.read ? "bg-transparent" : "bg-accent")} aria-label={row.read ? "Gelesen" : "Ungelesen"} />
                </Td>
                <Td className="py-2.5">
                  <button
                    type="button"
                    className={cn(
                      "flex w-full min-w-0 flex-col rounded-md text-left outline-none focus-visible:text-accent focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
                      !row.read && "font-semibold",
                    )}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(row.id);
                    }}
                  >
                    <span className="flex items-baseline gap-3">
                      <span className="min-w-0 flex-1 truncate">{sender}</span>
                      {/* Narrow: the date sits next to the name. */}
                      <span suppressHydrationWarning className="shrink-0 text-sm font-normal whitespace-nowrap text-muted @xl:hidden">
                        {formatWhen(row.createdAt)}
                      </span>
                    </span>
                    {email && email !== sender && <span className="truncate text-sm font-normal text-muted">{email}</span>}
                    {/* Narrow: the subject goes under the sender. */}
                    <span className={cn("truncate text-sm @xl:hidden", row.read ? "font-normal text-muted" : "font-semibold")}>{subject}</span>
                  </button>
                </Td>
                <Td className={cn("hidden truncate @xl:table-cell", !row.read && "font-semibold")}>{subject}</Td>
                {showForm && <Td className="hidden truncate text-muted @4xl:table-cell">{form?.label ?? row.form}</Td>}
                <Td suppressHydrationWarning className="hidden whitespace-nowrap text-muted @xl:table-cell">
                  {formatWhen(row.createdAt)}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </div>
  );
}

function MailStatus({ submission, notifyOn, onResent }: { submission: Submission; notifyOn: boolean; onResent: (patch: Partial<Submission>) => void }) {
  const [pending, startTransition] = useTransition();
  const canResend = useCan("forms.resend");
  const resend = () =>
    startTransition(async () => {
      const result = await resendSubmissionMail(submission.id);
      if (!result.ok) {
        toast.error("Nicht verschickt", { description: result.error });
        onResent({ mailStatus: "failed", mailError: result.error });
        return;
      }
      toast.success("Benachrichtigung verschickt");
      onResent({ mailStatus: "sent", mailError: null, mailedAt: new Date().toISOString() });
    });

  if (submission.mailStatus === "sent") {
    return (
      <p className="flex items-center gap-2 text-sm text-muted">
        <CircleCheck className="size-4 text-success" strokeWidth={2} />
        Benachrichtigung per E-Mail verschickt
      </p>
    );
  }
  if (submission.mailStatus === "failed") {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
        <CircleAlert className="size-4 shrink-0" strokeWidth={2} />
        <span className="min-w-0 flex-1">Benachrichtigung fehlgeschlagen{submission.mailError ? `: ${submission.mailError}` : ""}</span>
        {canResend && <Button variant="secondary" size="sm" onClick={resend} disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          Erneut senden
        </Button>}
      </div>
    );
  }
  // E.g. moved out of spam: no mail went out, but notifications are on now.
  if (notifyOn) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <BellOff className="size-4 shrink-0" strokeWidth={1.75} />
        <span className="min-w-0 flex-1">Keine Benachrichtigung verschickt</span>
        {canResend && <Button variant="secondary" size="sm" onClick={resend} disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          Jetzt senden
        </Button>}
      </div>
    );
  }
  return (
    <p className="flex items-center gap-2 text-sm text-muted">
      <BellOff className="size-4" strokeWidth={1.75} />
      Keine E-Mail-Benachrichtigung eingerichtet
    </p>
  );
}

export function MessageDetail({ initial, form, settings, back }: {
  initial: Submission;
  form?: FormDef;
  settings?: Pick<FormSettingsInput, "notify" | "subject" | "replyBody" | "replySubject">;
  back: string;
}) {
  const [submission, setSubmission] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const kern = useKern();
  const canDelete = useCan("forms.delete");
  const canUpdate = useCan("forms.update");
  const marked = useRef(false);
  useEffect(() => {
    if (!canUpdate || initial.read || marked.current) return;
    marked.current = true;
    void updateSubmissions([initial.id], { read: true }).then(result => {
      if (!result.ok) toast.error(result.error);
      else void refreshStatus();
    });
  }, [canUpdate, initial.id, initial.read]);

  function apply(patch: { read?: boolean; archived?: boolean; spam?: boolean } | null) {
    start(async () => {
      const result = patch ? await updateSubmissions([submission.id], patch) : await deleteSubmissions([submission.id]);
      if (!result.ok) return void toast.error(result.error);
      void refreshStatus();
      router.replace(back);
    });
  }

  const { subject, email } = summarize(submission, form);
  const replyHref = form && settings
    ? replyMailto({ form, data: submission.data, siteName: kern.site.name, createdAt: submission.createdAt }, settings)
    : null;
  const href = replyHref ?? (email ? `mailto:${email}?subject=${encodeURIComponent(`Re: ${subject}`)}` : null);
  const known = new Set(form?.fields.map((f) => f.name));
  const rows = [
    ...(form?.fields ?? []).map((f) => {
      const raw = submission.data[f.name] ?? "";
      return { key: f.name, label: cleanLabel(f.label), value: raw ? displayValue(form, f.name, raw) : "" };
    }),
    ...Object.entries(submission.data)
      .filter(([key]) => !known.has(key) && !key.startsWith("_"))
      .map(([key, value]) => ({ key, label: key, value })),
  ];
  return (
    <PageContainer>
      <TopbarTitle>
        <nav aria-label="Formularpfad" className="flex min-w-0 items-center gap-1.5 text-sm text-muted @sm/trail:gap-2.5 @sm/trail:text-base">
          <Link href={back} className="flex items-center gap-2 hover:text-foreground" aria-label="Formulare">
            <Inbox className="size-[18px] shrink-0" strokeWidth={1.75} />
            <span className="hidden @min-[23rem]/trail:block">Formulare</span>
          </Link>
          <ChevronRight className="size-3.5 shrink-0" />
          <span aria-current="page" className="truncate font-semibold tracking-tight text-foreground">Nachricht</span>
        </nav>
      </TopbarTitle>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="min-w-0 space-y-5 p-5 wrap-anywhere">
          <h1 className="text-2xl font-semibold tracking-tight">{subject}</h1>
          {submission.spam && <p className="text-sm text-warning">Als Spam erkannt {submission.spamReason}</p>}
          <dl className="space-y-4">
            {rows.filter(field => field.value && field.value !== email && !(field.value === subject && /betreff|subject|thema/i.test(field.key))).map(field => (
              <div key={field.key}>
                <dt className="text-sm text-muted">{field.label}</dt>
                <dd className="mt-1 whitespace-pre-line">{field.value}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card className="min-w-0 space-y-5 p-5 wrap-anywhere">
          <div className="flex gap-2">
            {href ? <a href={href} className={buttonStyles({ className: "flex-1" })}><Reply />Antworten</a>
              : <Button disabled className="flex-1"><Reply />Antworten</Button>}
            {(canDelete || canUpdate) && (
              <Menu>
                <Tooltip label="Mehr">
                  <MenuTrigger disabled={pending} aria-label="Mehr" className={buttonStyles({ variant: "secondary", size: "icon" })}>
                    <EllipsisVertical />
                  </MenuTrigger>
                </Tooltip>
                <MenuContent>
                  {canUpdate && <>
                    {!submission.spam && <MenuItem icon={submission.archived ? ArchiveRestore : Archive} onClick={() => apply({ archived: !submission.archived })}>
                      {submission.archived ? "Zurück in den Posteingang" : "Archivieren"}
                    </MenuItem>}
                    <MenuItem icon={submission.spam ? ShieldCheck : ShieldAlert} onClick={() => apply({ spam: !submission.spam, archived: false, read: true })}>
                      {submission.spam ? "Kein Spam" : "Als Spam markieren"}
                    </MenuItem>
                    <MenuItem icon={MailOpen} onClick={() => apply({ read: false })}>Als ungelesen markieren</MenuItem>
                  </>}
                  {canDelete && <MenuItem icon={Trash2} danger onClick={() => setConfirm(true)}>Löschen</MenuItem>}
                </MenuContent>
              </Menu>
            )}
          </div>
          <dl className="space-y-4">
            <div><dt className="text-sm text-muted">Formular</dt><dd>{form?.label ?? submission.form}</dd></div>
            <div><dt className="text-sm text-muted">E-Mail</dt><dd>{email || "Keine E-Mail-Adresse"}</dd></div>
            <div><dt className="text-sm text-muted">Eingegangen</dt><dd suppressHydrationWarning>{new Date(submission.createdAt).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}</dd></div>
            {submission.page && <div><dt className="text-sm text-muted">Seite</dt><dd>{submission.page}</dd></div>}
          </dl>
          {!submission.spam && <MailStatus submission={submission} notifyOn={Boolean(settings?.notify)}
            onResent={patch => setSubmission(current => ({ ...current, ...patch }))} />}
        </Card>
      </div>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Nachricht löschen?"
        description="Die Nachricht wird endgültig gelöscht. Das lässt sich nicht rückgängig machen."
        confirmLabel="Löschen" danger onConfirm={() => apply(null)} />
    </PageContainer>
  );
}
