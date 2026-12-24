"use client";

import { revealField } from "@/components/kern/reveal-field";
import { useRouter } from "next/navigation";
import { EditorAccordion } from "@/components/kern/editor-accordion";
import { useEffect, useId, useState, useTransition } from "react";
import { Menu, MenuTrigger, MenuContent, MenuItem } from "@/components/ui/menu";
import { SearchSelect } from "@/components/ui/search-select";
import { Select } from "@/components/ui/select";
import { CopyField } from "@/components/ui/copy-field";
import { Input } from "@/components/ui/field";
import { Check, ChevronDown, Search } from "lucide-react";
import { FieldInput } from "@/components/kern/field-renderer";
import { useCan, useKern } from "@/components/kern/kern-provider";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/display";
import { toast } from "@/components/ui/toast";
import type { EntryValues, GlobalDef, FieldDef } from "@/lib/kern-types";

import { isLegalField } from "@/lib/company-fields";
import { saveGlobal } from "@/server/actions/content";

export type GlobalItem = { global: GlobalDef; values: EntryValues; updated: string | null; icon: React.ReactNode };

const same = (a: EntryValues, b: EntryValues) => JSON.stringify(a) === JSON.stringify(b);

const tabStyle = "flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted hover:bg-subtle focus-visible:outline-accent focus-visible:-outline-offset-2 aria-pressed:bg-accent-soft aria-pressed:text-accent data-[current=true]:bg-accent-soft data-[current=true]:text-accent @min-[72rem]:px-4 @min-[60rem]:px-3";

const isSideField = (field: FieldDef) => field.type === "image" || field.type === "video" || field.type === "boolean";
const isShort = (field: FieldDef) => ["text", "number", "email", "date", "select"].includes(field.type);
const isPostal = (field: FieldDef) => /\b(plz|postleitzahl|zip|postalcode)\b/i.test(field.label + " " + field.name);

function fieldKeywords(field: FieldDef): string {
  return [field.name, field.label, field.description, ...(field.fields?.map(fieldKeywords) ?? [])].join(" ");
}

function fieldRows(fields: FieldDef[]) {
  const rows: FieldDef[][] = [];
  for (const field of fields) {
    const row = rows.at(-1);
    if (row?.length === 1 && isShort(row[0]) && isShort(field) && !isPostal(field)) {
      row.push(field);
    } else {
      rows.push([field]);
    }
  }
  return rows;
}

export function GlobalsEditor({ globals, initialKey, sidebar }: { globals: GlobalItem[]; initialKey?: string; sidebar?: { hint: { target: string }; select: (key: string) => void; show: (ref: string) => void } }) {
  const router = useRouter();
  const { config } = useKern();
  const canEdit = useCan("globals.edit");
  const [activeKey, setActiveKey] = useState(
    globals.some((g) => g.global.key === initialKey) ? initialKey! : globals[0].global.key,
  );
  // Saved and edited values per global, so switching tabs keeps unsaved edits.
  const [saved, setSaved] = useState(() => Object.fromEntries(globals.map((g) => [g.global.key, g.values])));
  const [drafts, setDrafts] = useState(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(0);
  const [resetOpen, setResetOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase("de");
  const matches = (text: string) => text.toLocaleLowerCase("de").includes(term);
  function matchesField(field: FieldDef): boolean {
    return matches(field.label) || matches(field.description ?? "") || !!field.fields?.some(matchesField);
  }
  // Keep the underlying keys and paths intact for existing sites and variable references.
  const company = globals.find(g => g.global.label === "Firmendaten" || g.global.key === "firma");
  const contact = company && globals.find(g => g.global.label === "Kontaktdaten");
  const addressFields = ["strasse", "plz", "ort"];
  const sharedAddress = company && contact && addressFields.every(name => company.global.fields.some(field => field.name === name))
    && contact.global.fields.some(field => field.name === "adresse");
  function updateField(id: string, name: string, value: unknown) {
    setDrafts(previous => {
      const next = { ...previous, [id]: { ...previous[id], [name]: value } };
      if (sharedAddress && id === company.global.key && [...addressFields, "hausnummer", "adresszusatz", "land"].includes(name)) {
        const { strasse, hausnummer, adresszusatz, plz, ort, land } = next[id];
        const adresse = [[strasse, hausnummer].filter(Boolean).join(" "), adresszusatz, [plz, ort].filter(Boolean).join(" "), land].filter(Boolean).join(", ");
        const target = contact.global.key;
        next[target] = { ...previous[target], adresse };
      }
      return next;
    });
  }
  function visibleFields(item: GlobalItem) {
    return item.global.fields.filter(field => field.type !== "blocks" && field.name !== "adresseSichtbar"
      && !(sharedAddress && item === contact && field.name === "adresse"));
  }
  const sections = (item: GlobalItem) => item === company && contact ? [item, contact] : [item];
  const results = globals.filter(item => item !== contact && sections(item).some(section =>
    matches(section.global.label) || matches(section.global.description ?? "") || visibleFields(section).some(matchesField)));
  const active = results.find(item => sections(item).some(g => g.global.key === (sidebar?.hint.target.split("#")[0] || activeKey))) ?? results[0] ?? company ?? globals[0];
  const key = active.global.key;
  const group = sections(active);
  const overflow = results.slice(4);
  const inOverflow = overflow.some(item => item.global.key === key);
  const legal = active === company ? visibleFields(active).filter(isLegalField) : [];
  const main = visibleFields(active).filter(field => !legal.includes(field) && (group.length > 1 || !isSideField(field)));
  const side = visibleFields(active).filter(isSideField);
  const split = group.length === 1 && main.length > 0 && side.length > 0;
  const blocks = [
    { id: "main", title: "", owner: key, fields: main.length ? main : side },
    ...group.slice(1).map(item => ({ id: "contact", title: item.global.label, owner: item.global.key, fields: visibleFields(item) })),
    { id: "legal", title: "Rechtliche Angaben", owner: key, fields: legal },
  ].filter(block => block.fields.length > 0);
  function renderField(field: FieldDef, key: string) {
    if (field.name === "sitemapUrl" && globals.some(g => g.global.key === key && g.global.robotsSitemap)) {
      const url = /^[ \t]*sitemap[ \t]*:[ \t]*([^\s#]+)/im.exec(String(drafts[key].robotsTxt ?? ""))?.[1];
      return (
        <div key={field.name} data-global-field={key + "#" + field.name} data-match={term && matchesField(field) ? "true" : undefined}
          className="grid min-w-0 gap-2 rounded-xl data-[match=true]:ring-2 data-[match=true]:ring-accent/60">
          {!sidebar && <span className="text-[15px] font-medium">{field.label}</span>}
          {url ? <CopyField label={field.label} value={url} /> :
            <Input readOnly aria-label={field.label} value="" placeholder="Keine Sitemap in robots.txt angegeben" />}
        </div>
      );
    }
    const keywords = (field.type === "textarea" || field.type === "text") && field.name === "keywords";
    const value = drafts[key][field.name];
    return (
      <div key={field.name} data-global-field={key + "#" + field.name} data-match={term && matchesField(field) ? "true" : undefined}
        className={sidebar && field.type !== "boolean" ? "editor-accordion-field" : "min-w-0 rounded-xl transition-shadow data-[match=true]:bg-accent-soft data-[match=true]:ring-2 data-[match=true]:ring-accent/60 data-[match=true]:ring-offset-4 data-[match=true]:ring-offset-accent-soft"}>
        <FieldInput
          compact={!!sidebar}
          field={keywords ? { ...field, type: "tags", description: "Mit Enter oder Komma hinzufügen" } : field}
          value={keywords ? String(value ?? "").split(",").map(tag => tag.trim()).filter(Boolean) : value}
          error={errors[key + "." + field.name]}
          marks={config.marks}
          onChange={value => updateField(key, field.name, keywords && Array.isArray(value) ? value.join(", ") : value)}
        />
      </div>
    );
  }
  const changed = (k: string) => !same(drafts[k], saved[k]);
  const isDirty = (k: string) => changed(k) || (k === company?.global.key && !!contact && changed(contact.global.key));
  const anyDirty = globals.some((g) => isDirty(g.global.key));

  useEffect(() => {
    if (!anyDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);

  function select(next: string) {
    setActiveKey(next);
    setErrors({});
    window.history.replaceState(null, "", `?key=${encodeURIComponent(next)}`);
  }

  function save() {
    startTransition(async () => {
      let partial = false;
      for (const { global } of group) {
        const id = global.key;
        if (!changed(id)) continue;
        const result = await saveGlobal(id, drafts[id]);
        if (!result.ok) {
          setErrors(Object.fromEntries(Object.entries(result.errors ?? {}).map(([name, error]) => [id + "." + name, error])));
          toast.error(partial ? "Nur teilweise gespeichert" : "Speichern fehlgeschlagen", { description: global.label + " · " + result.error });
          return;
        }
        partial = true;
        setSaved(s => ({ ...s, [id]: result.data }));
        setDrafts(d => d[id] === drafts[id] ? { ...d, [id]: result.data } : d);
      }
      setErrors({});
      toast.success(`${active.global.label} gespeichert`, { description: "Die Änderung liegt im Entwurf und gilt auf allen Seiten." });
      router.refresh();
    });
  }

  function reset() {
    setDrafts(d => ({ ...d, ...Object.fromEntries(group.map(({ global }) => [global.key, saved[global.key]])) }));
    setErrors({});
    setVersion((v) => v + 1);
    toast.info("Zurückgesetzt");
  }

  const accordionName = useId();
  const hint = sidebar?.hint;
  useEffect(() => {
    const target = hint?.target;
    if (!target?.includes("#")) return;
    let clear: (() => void) | undefined;
    const frame = requestAnimationFrame(() => {
      const field = document.querySelector<HTMLElement>(`[data-global-field="${CSS.escape(target.split(".")[0])}"]`);
      if (!field) return;
      const accordion = field.closest("details");
      if (accordion) accordion.open = true;
      clear = revealField(field, 650);
    });
    return () => { cancelAnimationFrame(frame); clear?.(); };
  }, [hint]);

  const sidebarFields = group.flatMap(item => visibleFields(item).map(field => ({ field, owner: item.global.key })));
  const switches = sidebarFields.filter(({ field }) => field.type === "boolean");
  if (sidebar) return (
    <>
      <div className="p-4">
        <div className="grid grid-cols-2 items-center gap-2">
          <Select className="min-w-0" aria-label="Bereich auswählen" value={key} onValueChange={sidebar.select}
            items={results.map(({ global }) => ({ value: global.key, label: global.label + (isDirty(global.key) ? " •" : "") }))} />
          <SearchSelect
            label="Suchen"
            items={results.flatMap(area => sections(area).flatMap(item =>
              visibleFields(item).map(field => ({
                label: field.label,
                hint: area.global.label,
                value: item.global.key + "#" + field.name,
                keywords: [item.global.label, fieldKeywords(field), JSON.stringify(drafts[item.global.key][field.name])].join(" "),
              }))
            ))}
            onSelect={item => sidebar.select(item.value)}
          />
        </div>
        <p className="mt-2 text-sm text-muted">Änderungen gelten auf der gesamten Website.</p>
      </div>
      <div key={key} className="min-h-0 flex-1 overflow-y-auto">
        <fieldset key={version} disabled={!canEdit || pending} className="grid min-w-0 gap-1 p-3">
          {sidebarFields.filter(({ field }) => field.type !== "boolean").map(({ field, owner }) => (
            <EditorAccordion target={JSON.stringify({ ref: owner + "#" + field.name })} onShow={() => sidebar.show(owner + "#" + field.name)} fieldType={field.type} key={owner + "." + field.name} name={accordionName} title={field.label + (field.required ? " *" : "")}>
              {renderField(field, owner)}
            </EditorAccordion>
          ))}
          {switches.length > 0 && (
            <EditorAccordion fieldType="boolean" name={accordionName} title="Eigenschaften">
              <div className="flex flex-col gap-5">
                {switches.map(({ field, owner }) => <div key={owner + "." + field.name}>{renderField(field, owner)}</div>)}
              </div>
            </EditorAccordion>
          )}
        </fieldset>
      </div>
      {canEdit && <div className="flex flex-wrap justify-end gap-2 border-t border-border p-3">
        <Button size="sm" variant="ghost" disabled={!isDirty(key) || pending} onClick={() => setResetOpen(true)}>Zurücksetzen</Button>
        <Button size="sm" disabled={!isDirty(key) || pending} onClick={save}>{pending ? "Speichert…" : "Speichern"}</Button>
      </div>}
      <ConfirmDialog open={resetOpen} onOpenChange={setResetOpen} title="Änderungen zurücksetzen?"
        description={`Alle ungespeicherten Änderungen an „${active.global.label}“ gehen verloren.`}
        confirmLabel="Zurücksetzen" danger onConfirm={reset} />
    </>
  );

  return (
    <>
      <div className="@container mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {results.length > 0 && (
          <div role="group" aria-label="Website-Informationen" className="flex w-fit min-w-0 max-w-full items-center gap-1 rounded-xl border border-border bg-surface p-1">
            <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
              {results.slice(0, 4).map(({ global, icon }) => (
                <button key={global.key} type="button" aria-pressed={global.key === key} onClick={() => select(global.key)}
                  className={tabStyle}>
                  {icon}
                  {global.label}
                  {isDirty(global.key) && <span className="size-2 rounded-full bg-warning" aria-label="Ungespeichert" />}
                </button>
              ))}
            </div>
            {overflow.length > 0 && (
              <Menu>
                <MenuTrigger data-current={inOverflow} className={tabStyle}>
                  {inOverflow && active.icon}
                  <span className="max-w-32 truncate">{inOverflow ? active.global.label : "Mehr"}</span>
                  {overflow.some(item => isDirty(item.global.key)) && <span className="size-2 rounded-full bg-warning" aria-label="Ungespeichert" />}
                  <ChevronDown className="size-4" />
                </MenuTrigger>
                <MenuContent className="max-h-[min(24rem,60vh)] overflow-y-auto">
                  {overflow.map(({ global, icon }) => (
                    <MenuItem key={global.key} onClick={() => select(global.key)} aria-current={global.key === key}
                      className="aria-current:text-accent">
                      {icon}
                      {global.label}
                      {isDirty(global.key) && <span className="size-2 rounded-full bg-warning" aria-label="Ungespeichert" />}
                      {global.key === key && <Check className="ml-auto size-4" />}
                    </MenuItem>
                  ))}
                </MenuContent>
              </Menu>
            )}
          </div>
        )}
        <div className="relative ml-auto w-full shrink-0 sm:w-56 @min-[60rem]:w-64 @min-[72rem]:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted" strokeWidth={1.75} />
          <Input type="search" value={query} onChange={event => setQuery(event.target.value)}
            aria-label="Informationen durchsuchen" placeholder="Informationen durchsuchen …" className="h-[46px] border-border pl-11 hover:border-border focus:border-border" />
        </div>
      </div>
      {results.length === 0 ? (
        <p role="status" className="py-8 text-center text-muted">Keine Informationen gefunden.</p>
      ) : (
        <section aria-label={active.global.label} className="@container/form">
          <div className="grid grid-cols-1 items-start gap-5 @min-[50rem]/form:grid-cols-[minmax(0,1fr)_30%]">
            <Card className="min-w-0">
              <CardHeader
                title={active.global.label}
                description={group.length > 1 ? undefined : active.global.description || undefined}
                action={
                  isDirty(key) ? (
                    <Badge tone="warning" dot>
                      Ungespeichert
                    </Badge>
                  ) : undefined
                }
              />
              <CardContent className="flex flex-col gap-6">
                <fieldset key={key + ":" + version} disabled={!canEdit} className="min-w-0">
                  {blocks.map(block => (
                    <div key={block.id} className="@container/fields flex min-w-0 flex-col gap-5 not-first:mt-6 not-first:border-t not-first:border-border not-first:pt-6">
                      {block.title && <h3 className="text-base font-semibold tracking-tight">{block.title}</h3>}
                      {fieldRows(block.fields).map(row => (
                        <div key={row[0].name} className={row.length === 1 ? "min-w-0" : isPostal(row[0])
                          ? "grid gap-5 @min-[30rem]/fields:grid-cols-[1fr_2fr]"
                          : "grid gap-5 @min-[30rem]/fields:grid-cols-2"}>
                          {row.map(field => renderField(field, block.owner))}
                        </div>
                      ))}
                    </div>
                  ))}
                </fieldset>
                {canEdit && (
                  <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-6">
                    <div className="flex flex-wrap gap-3">
                      <Button variant="secondary" disabled={!isDirty(key) || pending} onClick={() => setResetOpen(true)}>
                        Zurücksetzen
                      </Button>
                      <Button disabled={!isDirty(key) || pending} onClick={save}>
                        {pending ? "Speichert…" : "Speichern"}
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
            {split && (
              <Card className="min-w-0">
                <CardContent>
                  <fieldset key={key + ":" + version} disabled={!canEdit} className="flex min-w-0 flex-col gap-5">
                    {side.map(field => renderField(field, key))}
                  </fieldset>
                </CardContent>
              </Card>
            )}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Änderungen zurücksetzen?"
        description={`Alle ungespeicherten Änderungen an „${active.global.label}“ gehen verloren.`}
        confirmLabel="Zurücksetzen"
        danger
        onConfirm={reset}
      />
    </>
  );
}
