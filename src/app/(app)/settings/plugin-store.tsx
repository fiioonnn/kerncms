"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarCheck, Check, Clock3, CodeXml, Compass, Database, Download, Eye, FilePenLine, FlaskConical, Loader2, PackageCheck, Puzzle, Search, ShieldCheck, Terminal } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs } from "@base-ui/react/tabs";
import { Badge, Card } from "@/components/ui/display";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { canOpenPlugin } from "@/lib/plugin-access";
import { useKern } from "@/components/kern/kern-provider";
import { toast } from "@/components/ui/toast";
import { installPlugin, uninstallPlugin } from "@/server/actions/plugins";

type StoreItem = {
  endpoint?: string;
  logo?: string;
  cover?: string;
  id: string;
  name: string;
  description: string;
  version: string;
  permissions: readonly string[];
  installed: boolean;
};

export function PluginStore({ siteId, siteName, items }: { siteId: string; siteName: string; items: StoreItem[] }) {
  const [query, setQuery] = useState("");
  const installed = items.filter(item => item.installed);
  const filters = query.trim().toLowerCase().split(/\s+/);
  const results = items.filter(item => {
    const text = [item.name, item.description, "kerncms", ...item.permissions].join(" ").toLowerCase();
    return filters.every(term => text.includes(term));
  });

  return (
    <section id="plugin-store" aria-label="Plugin-Store" className="@container">
      <Tabs.Root defaultValue="discover">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs.List aria-label="Plugins" className="flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1">
            {([
              ["discover", "Entdecken", Compass, 0],
              ["installed", "Installiert", PackageCheck, installed.length],
            ] as const).map(([key, label, Icon, count]) => (
              <Tabs.Tab key={key} value={key}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted hover:bg-subtle focus-visible:outline-accent focus-visible:-outline-offset-2 data-active:bg-accent-soft data-active:text-accent sm:px-4">
                <Icon className="hidden size-4 sm:block" strokeWidth={1.75} />
                {label}
                {count > 0 && <span className="rounded-full bg-subtle px-1.5 text-xs tabular-nums">{count}</span>}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          <div className="relative ml-auto w-full @min-[38rem]:w-72">
            <Search aria-hidden className="pointer-events-none absolute top-3.5 left-3.5 size-4 text-muted" />
            <Input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label="Plugins durchsuchen" placeholder="Plugins durchsuchen …" className="border-border pl-10" />
          </div>
        </div>
        {["discover", "installed"].map(tab => {
          const visible = tab === "installed" ? results.filter(item => item.installed) : results;
          const empty = tab === "installed" && !installed.length;
          return (
            <Tabs.Panel key={tab} value={tab} className="pt-5">
              {visible.length ? (
                <div className="grid gap-5 @min-[40rem]:grid-cols-2 @min-[65rem]:grid-cols-3">
                  {visible.map(item => <PluginCard key={siteId + ":" + item.id + ":" + String(item.installed)} item={item} siteId={siteId} siteName={siteName} />)}
                </div>
              ) : (
                <EmptyState icon={empty ? Puzzle : Search}
                  title={empty ? "Noch keine Plugins installiert" : "Keine passenden Plugins"}
                  description={empty ? "Unter „Entdecken“ finden Sie Erweiterungen für Ihre Website." : undefined}
                  action={!empty && query && <Button variant="secondary" onClick={() => setQuery("")}>Suche zurücksetzen</Button>} />
              )}
            </Tabs.Panel>
          );
        })}
      </Tabs.Root>
    </section>
  );
}

function PluginArt({ id }: { id: string }) {
  if (id === "booking") return (
    <div aria-hidden className="relative grid h-40 place-items-center overflow-hidden bg-linear-to-br from-sky-200 via-blue-300 to-indigo-400">
      <div className="absolute size-72 rounded-full border border-white/40 ring-32 ring-white/10" />
      <div className="absolute size-52 rounded-full border border-white/40" />
      <div className="relative -rotate-6 rounded-2xl bg-white p-3 shadow-xl shadow-blue-900/20">
        <div className="absolute inset-x-0 top-0 h-6 rounded-t-2xl bg-blue-600" />
        <div className="absolute -top-1.5 inset-x-5 flex justify-between">
          <span className="h-4 w-1.5 rounded-full bg-white shadow-sm" /><span className="h-4 w-1.5 rounded-full bg-white shadow-sm" />
        </div>
        <div className="mt-6 grid grid-cols-5 gap-1.5">
          {Array.from({ length: 15 }, (_, index) => <span key={index} className={index === 7 ? "size-3 rounded-sm bg-blue-600" : "size-3 rounded-sm bg-blue-100"} />)}
        </div>
        <Clock3 className="absolute -right-6 -bottom-3 size-14 rotate-12 rounded-full bg-white p-1 text-blue-600 shadow-md" />
      </div>
    </div>
  );
  if (id === "test-kit") return (
    <div aria-hidden className="relative grid h-40 place-items-center overflow-hidden bg-linear-to-br from-violet-950 to-violet-600">
      <div className="absolute inset-0 bg-[radial-gradient(#ffffff44_1px,transparent_1px)] bg-size-[16px_16px]" />
      <div className="relative w-36 rotate-6 rounded-2xl border border-white/30 bg-violet-950 shadow-xl">
        <div className="flex gap-1 border-b border-white/15 p-2.5">
          {["bg-violet-400","bg-fuchsia-300","bg-teal-300"].map(color => <span key={color} className={"size-1.5 rounded-full " + color} />)}
        </div>
        <Terminal className="m-4 size-9 text-teal-200" />
        <FlaskConical className="absolute -right-4 -bottom-2 size-16 -rotate-12 rounded-2xl bg-violet-100 p-3 text-violet-700 shadow-lg" />
      </div>
    </div>
  );
  return <div aria-hidden className="grid h-40 place-items-center bg-accent-soft text-accent"><Puzzle className="size-16" /></div>;
}

const accessGroups = [
  { id: "read", title: "Daten lesen", icon: Eye, tone: "bg-accent-soft text-accent" },
  { id: "edit", title: "Inhalte ändern", icon: FilePenLine, tone: "bg-warning-soft text-warning" },
  { id: "scripts", title: "Code ausführen", icon: CodeXml, tone: "bg-violet-500/10 text-violet-600 dark:text-violet-300" },
  { id: "storage", title: "Daten speichern", icon: Database, tone: "bg-success-soft text-success" },
  { id: "other", title: "Weitere Rechte", icon: ShieldCheck, tone: "bg-subtle text-foreground" },
] as const;

function accessGroup(permission: string) {
  if (/JavaScript/i.test(permission)) return "scripts";
  if (/speichern/i.test(permission)) return "storage";
  if (/bearbeiten|hinzufügen|bereitstellen/i.test(permission)) return "edit";
  if (/lesen|anzeigen/i.test(permission)) return "read";
  return "other";
}

const reasons: Record<string, Partial<Record<typeof accessGroups[number]["id"], string>>> = {
  booking: {
    read: "Damit Ihr Team eingehende Anfragen einsehen kann.",
    edit: "Für das Buchungsformular auf Ihrer Website.",
    scripts: "Damit Besucher das Formular abschicken können.",
    storage: "Damit Sie auf Terminanfragen antworten können.",
  },
  "test-kit": {
    read: "Für die Prüfung der Schnittstellen. Nur Plattformadministratoren haben Zugriff auf Kundenkontaktdaten.",
    edit: "Für die Testseite und die Prüfung von Inhaltsfunktionen.",
    scripts: "Für interaktive Tests auf der Testseite.",
    storage: "Für die Prüfung des Plugin-Speichers.",
  },
};

export function PluginAccess({ item }: { item: StoreItem }) {
  return (
    <>
      <h4 className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-5 text-accent" />Erforderliche Zugriffsrechte</h4>
      <p className="mt-1 mb-4 text-sm text-muted">Diese Rechte gelten für die ausgewählte Website und werden gemeinsam erteilt.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {accessGroups.map(({ id, title, icon: Icon, tone }) => {
          const permissions = item.permissions.filter(permission => accessGroup(permission) === id);
          if (!permissions.length) return null;
          const reason = reasons[item.id]?.[id];
          return (
            <section key={id} className="rounded-xl border border-border p-4">
              <h5 className="flex items-center gap-2 font-medium">
                <span className={"grid size-8 place-items-center rounded-lg " + tone}><Icon className="size-4" aria-hidden /></span>
                {title}
              </h5>
              {reason && <p className="mt-2 text-sm text-muted">{reason}</p>}
              <ul className="mt-3 grid gap-2">
                {permissions.map(permission => (
                  <li key={permission} className="flex gap-2 text-sm"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />{permission}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

export function PluginCard({ item, siteId, siteName, detail = false }: { detail?: boolean; item: StoreItem; siteId: string; siteName: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const canRead = canOpenPlugin(useKern(), item.id);
  const action = item.installed ? "Deinstallieren" : "Installieren";

  function confirm() {
    start(async () => {
      const result = await (item.installed ? uninstallPlugin(item.id, siteId) : installPlugin(item.id, siteId, item.version));
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setOpen(false);
      toast.success(item.name + (item.installed ? " deinstalliert" : " installiert"));
      router.refresh();
    });
  }

  return (
    <Card className={detail
      ? "grid min-w-0 items-center overflow-hidden sm:grid-cols-[14rem_1fr] [&>div:first-child]:h-full [&>div:first-child]:min-h-40"
      : "relative flex min-w-0 flex-col overflow-hidden transition-shadow hover:shadow-popover"}>
      {item.cover ? (
        <div className="relative h-40 overflow-hidden bg-linear-to-br from-accent-soft to-subtle">
          <Image unoptimized fill src={item.cover} alt="" className="object-contain p-3 drop-shadow-md" />
        </div>
      ) : <PluginArt id={item.id} />}
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-5 wrap-anywhere">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-border">
            {item.logo ? (
              <Image unoptimized width={42} height={42} className="size-full rounded-[11px] object-contain" src={item.logo} alt="" />
            ) : item.id === "booking" ? <CalendarCheck className="text-accent" /> : item.id === "test-kit" ? <CodeXml className="text-violet-500" /> : <Puzzle />}
          </span>
          <div className="min-w-0">
            {detail ? <h1 className="text-2xl font-semibold tracking-tight">{item.name}</h1> : (
              <h3 className="text-lg font-semibold tracking-tight">
                <Link href={"/settings/plugins/" + encodeURIComponent(item.id)}
                  className="after:absolute after:inset-0 focus-visible:outline-accent">{item.name}</Link>
              </h3>
            )}
            <p className="text-sm text-muted">kerncms · v{item.version}</p>
          </div>
        </div>
        <p className="flex-1 text-[15px] text-muted">{item.description}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {item.installed && <Badge tone="success" dot>Installiert</Badge>}
          <div className="relative ml-auto flex items-center gap-2">
            <Button size="sm" variant={item.installed ? "ghost" : "primary"} onClick={() => setOpen(true)}>
              {item.installed ? "Verwalten" : <><Download />Installieren</>}
            </Button>
            {item.installed && canRead && (item.id === "booking" || item.id === "test-kit" || item.endpoint) && (
              <Link className={buttonStyles({ size: "sm" })} href={"/plugins/" + encodeURIComponent(item.id)}>Öffnen <ArrowRight /></Link>
            )}
          </div>
        </div>
      </div>
      <Dialog open={open} onOpenChange={next => { if (!pending) setOpen(next); }}>
        <DialogContent
          size="lg"
          title={item.name + (item.installed ? " verwalten" : " installieren")}
          description={siteName + " · kerncms · v" + item.version}
          footer={<>
            <DialogClose disabled={pending} className={buttonStyles({ variant: "secondary" })}>Abbrechen</DialogClose>
            <Button disabled={pending} variant={item.installed ? "danger" : "primary"} onClick={confirm}>
              {pending && <Loader2 className="animate-spin" />}{action}
            </Button>
          </>}
        >
          <PluginAccess item={item} />
          {!item.installed && (
            <p className="mt-4 rounded-xl bg-accent-soft p-4 text-sm">
              Die Installation ändert Ihren Entwurf. Die Änderungen werden nach der Veröffentlichung auf Ihrer Website sichtbar.
            </p>
          )}
          {item.installed && (
            <p className="mt-5 rounded-xl bg-danger-soft p-4 text-sm text-danger">
              Bei der Deinstallation werden alle gespeicherten Plugin-Daten endgültig gelöscht. Die zugehörigen Seiten, Seitenbereiche und Variablen werden entfernt.
            </p>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
