"use client";

import { revealField } from "@/components/kern/reveal-field";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { EditorAccordion } from "@/components/kern/editor-accordion";
import { EllipsisVertical, Plus, ArrowLeft, ArrowUpRight, Rows3, Library, Files, FileText, Globe, FileCog, SearchCheck, Pencil, Trash2, X } from "lucide-react";
import { useCan, useKern } from "@/components/kern/kern-provider";
import { NewPageDialog } from "@/components/actions/create-dialogs";
import { Menu, MenuTrigger, MenuContent, MenuItem } from "@/components/ui/menu";
import { BlockIcon } from "./block-icons";
import { systemVariables } from "@/lib/system-variables";
import { VariableSources } from "@/components/kern/global-variable";
import { FieldInput } from "@/components/kern/field-renderer";
import { Button, buttonStyles } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Tooltip } from "@/components/ui/overlay";
import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import { StatusBadge } from "./page-picker";
import { Tab, TabPanel, Tabs } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import type { BlockData, BlockDef, FieldDef, MarkDef, PageData, PageSummary, PageSeo } from "@/lib/kern-types";
import { cn } from "@/lib/utils";
import { AddBlockDialog } from "./add-block-dialog";
import { Select } from "@/components/ui/select";
import { SourceEntries } from "./source-entries";
import { BlockOutline, rowButton } from "./block-outline";
import { useResizableWidth } from "./use-resizable-width";

export type SidebarTab = "properties" | "blocks" | "pages" | "page" | "seo" | "globals" | "collections";

const panels = [
  ["pages", "Seiten", Files],
  ["blocks", "Seitenbereiche", Rows3],
  ["page", "Seiteneinstellungen", FileCog],
  ["globals", "Website-Informationen", Globe],
  ["collections", "Sammlungen", Library],
  ["seo", "SEO", SearchCheck],
] as const;

const pageFields: FieldDef[] = [
  { name: "title", type: "text", label: "Titel", required: true },
  { name: "path", type: "text", label: "Pfad", description: "Adresse der Seite, z. B. /ueber-uns." },
];

const seoFields: FieldDef[] = [
  { name: "title", type: "text", label: "Titel für Suchmaschinen", description: "Leer lassen, um den Seitentitel zu verwenden." },
  { name: "description", type: "textarea", label: "Beschreibung", description: "Erscheint in Suchergebnissen unter dem Titel." },
  { name: "image", type: "image", label: "Vorschaubild", description: "Wird beim Teilen in sozialen Netzwerken angezeigt." },
  { name: "noindex", type: "boolean", label: "Nicht in Suchmaschinen anzeigen" },
];

function PanelTransition({ active, section }: { active: SidebarTab; section?: BlockDef }) {
  const [, title, Icon] = panels.find(([value]) => value === (active === "properties" ? "blocks" : active))!;
  const ref = useRef<HTMLDivElement>(null);
  const [finished, setFinished] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = element.animate([
      { opacity: 0, easing: "ease-out" },
      { opacity: 1, offset: 140 / 1100 },
      { opacity: 1, offset: 750 / 1100, easing: "ease-in-out" },
      { opacity: 0 },
    ], { duration: 1100, fill: "both" });
    animation.onfinish = () => setFinished(true);
    return () => animation.cancel();
  }, []);

  if (finished) return null;
  return (
    <div ref={ref} aria-hidden="true" style={{ opacity: 0 }}
      className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-surface px-4 text-center text-lg font-semibold tracking-tight">
      <div className="flex flex-col items-center gap-3">
        {section ? <BlockIcon name={section.icon} className="size-8 text-accent" strokeWidth={1.75} /> : <Icon className="size-8 text-accent" strokeWidth={1.75} />}
        {section?.label ?? title}
      </div>
    </div>
  );
}

function PanelHeader({ title, description, count }: { title: string; description: string; count?: number }) {
  return (
    <header className="min-w-0 shrink-0 border-b border-border px-5 py-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        {title}
        {count !== undefined && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-soft px-1.5 text-xs font-semibold tracking-normal text-accent tabular-nums">{count}</span>}
      </h2>
      <p className="mt-0.5 truncate text-sm text-muted">{description}</p>
    </header>
  );
}

export function EditorSidebar({
  tab,
  onTabChange,
  panelTransition,
  pages, current, onPageSelect, onPageSettings, seoPanel, globalPanel, returnParams, resumeScroll, entryId, collectionKey, onCollectionChange,
  page,
  defs,
  blockDefs,
  marks,
  selected,
  revision,
  fieldRevs,
  canEdit,
  onSelect,
  onOpen,
  onShowField,
  onFieldChange,
  onPageChange,
  onSeoChange,
  onAdd,
  onMove,
  onDuplicate,
  onRemove,
  onOpenGlobal,
  focusPath,
  focusSelection, seoHint,
  drawer = false,
}: {
  tab: SidebarTab;
  panelTransition: { id: number; target: SidebarTab; blockType?: string } | null;
  pages: PageSummary[];
  seoPanel: React.ReactNode;
  collectionKey: string;
  returnParams: string;
  resumeScroll?: number;
  entryId: string | null;
  onCollectionChange: (key: string, id?: string | null) => void;
  globalPanel: React.ReactNode;
  current: string;
  onPageSelect: (name: string) => void;
  onPageSettings: (name: string) => void;
  onTabChange: (tab: SidebarTab) => void;
  page: PageData;
  defs: Map<string, BlockDef>;
  blockDefs: BlockDef[];
  marks: MarkDef[];
  selected: BlockData | undefined;
  /** Bumped on undo/redo/discard so the fields remount with the restored values. */
  revision: number;
  /** Per-field remount counters (`blockId:field`), bumped when the preview changed a rich field. */
  fieldRevs: Record<string, number>;
  canEdit: boolean;
  onSelect: (id: string) => void;
  /** Select and show its properties. */
  onOpen: (id: string) => void;
  onShowField: (blockId: string, field: string) => void;
  onFieldChange: (blockId: string, field: string, value: unknown) => void;
  onPageChange: (field: "title" | "path", value: string) => void;
  onSeoChange: (field: keyof PageSeo, value: unknown) => void;
  onAdd: (def: BlockDef) => void;
  onMove: (id: string, toIndex: number) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  /** Opens a global in the editor's dialog. */
  onOpenGlobal: (key: string) => void;
  /** Path of the element clicked in the preview (e.g. "buttonLabel", "tiles.0.title"), or null for the whole block. */
  focusPath: string | null;
  seoHint: { field: string } | null;
  focusSelection: { blockId: string; path: string } | null;
  /** Rendered inside the slide-over panel on small screens. */
  drawer?: boolean;
}) {
  // The target is kept after closing so the dialog text stays put during its exit animation.
  const [removeOpen, setRemoveOpen] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<BlockData | null>(null);
  const resize = useResizableWidth();
  const label = (block: BlockData | null | undefined) => (block ? (defs.get(block.type)?.label ?? block.type) : "");
  const askRemove = (block: BlockData | undefined) => {
    if (!block) return;
    setPendingRemove(block);
    setRemoveOpen(true);
  };

  const blocks = page.blocks;
  const def = selected ? defs.get(selected.type) : undefined;
  const fields = def?.fields.filter(field => field.type !== "blocks") ?? [];
  const switches = fields.filter(field => field.type === "boolean");
  const groups = fields.filter(field => field.type !== "boolean").map(field => ({
    key: "field:" + field.name, title: field.label + (field.required ? " *" : ""), fields: [field],
  }));
  if (switches.length) groups.push({ key: "switches", title: "Eigenschaften", fields: switches });
  const canCreate = useCan("pages.create");
  const canSettings = useCan("pages.settings");
  const { config } = useKern();
  const websiteSources = config.globalVariables
    ? config.globals.map(group => ({
        ...group,
        fields: group.fields.filter(field => ["text", "textarea", "email", "number"].includes(field.type)),
      })).filter(group => group.fields.length)
    : [];
  const sources = [...websiteSources, systemVariables, ...(config.pluginVariables ?? [])];
  const sourceCollection = def?.source?.kind === "collection" ? config.collections.find((c) => c.key === def.source!.key) : undefined;
  const pageRef = useRef<HTMLDivElement>(null);
  const accordionName = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<HTMLDivElement>(null);
  const active = tab === "properties" && !selected ? "blocks" : tab;
  useLayoutEffect(() => {
    const scroll = panelRef.current?.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden]) .overflow-y-auto');
    if (!scroll) return;
    const update = () => {
      const top = Math.min(32, Math.max(0, scroll.scrollTop));
      const bottom = Math.min(32, Math.max(0, scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop));
      scroll.style.maskImage = top || bottom ? `linear-gradient(transparent, black ${top}px, black calc(100% - ${bottom}px), transparent)` : "";
    };
    const observer = new ResizeObserver(update);
    const observe = () => {
      observer.disconnect();
      observer.observe(scroll);
      for (const child of scroll.querySelectorAll(":scope > *, :scope > .contents > *")) observer.observe(child);
      update();
    };
    const mutations = new MutationObserver(observe);
    mutations.observe(scroll, { childList: true, subtree: true });
    observe();
    scroll.addEventListener("scroll", update, { passive: true });
    return () => {
      scroll.removeEventListener("scroll", update);
      mutations.disconnect();
      observer.disconnect();
    };
  }, [active, selected?.id, revision, current]);
  useEffect(() => {
    if (active !== "page" || !seoHint) return;
    const element = pageRef.current?.querySelector<HTMLElement>(`[data-seo-field="${seoHint.field}"]`);
    if (element) return revealField(element, 700);
  }, [active, seoHint]);
  useEffect(() => {
    if (active !== "properties" || !focusPath) return;
    let field = focusRef.current?.querySelector<HTMLElement>(`[data-focus-path="${CSS.escape(focusPath.split(".")[0])}"]`);
    if (!field) return;
    const accordion = field.closest("details");
    if (accordion) accordion.open = true;
    const parts = focusPath.split(".").slice(1);
    let frame: number;
    let clear: (() => void) | undefined;
    function reveal() {
      if (!field) return;
      const next = parts.shift();
      if (next !== undefined) {
        const child = field.querySelector<HTMLElement>(`[data-focus-path="${CSS.escape(next)}"]`);
        if (child) {
          field = child;
          if (/^\d+$/.test(next)) {
            const toggle = child.querySelector<HTMLButtonElement>("button[aria-expanded]");
            if (toggle?.getAttribute("aria-expanded") === "false") toggle.click();
          }
          frame = requestAnimationFrame(reveal);
          return;
        }
      }
      clear = revealField(field, panelTransition ? 700 : 0);
    }
    frame = requestAnimationFrame(reveal);
    return () => { cancelAnimationFrame(frame); clear?.(); };
  }, [active, focusPath, focusSelection, selected?.id, panelTransition]);
  const Root = drawer ? "div" : "aside";

  return (
    <Root
      className={cn("relative flex flex-col bg-surface", drawer ? "min-h-0 flex-1" : "shrink-0 border-l border-border")}
      style={drawer ? undefined : { width: resize.width }}
    >
      {!drawer && (
        <>
          {/* Drag handle on the left edge; double-click resets the width. */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Seitenleiste verbreitern"
            aria-valuenow={resize.width}
            aria-valuemin={resize.min}
            aria-valuemax={resize.max}
            tabIndex={0}
            onPointerDown={resize.startDrag}
            onKeyDown={resize.onKeyDown}
            onDoubleClick={resize.reset}
            className="group absolute inset-y-0 -left-1.5 z-20 w-3 cursor-col-resize outline-none"
          >
            <span
              className={cn(
                "absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors",
                resize.dragging ? "bg-accent" : "bg-transparent group-hover:bg-accent/50 group-focus-visible:bg-accent",
              )}
            />
          </div>
          {/* While dragging, the preview iframe must not swallow pointer events. */}
          {resize.dragging && <div className="fixed inset-0 z-50 cursor-col-resize" />}
        </>
      )}
      <Tabs orientation="vertical" value={active === "properties" ? "blocks" : active} onValueChange={(value) => onTabChange(value as SidebarTab)} className="flex min-h-0 flex-1">
        <BaseTabs.List aria-label="Editorbereiche" className="order-last flex shrink-0 flex-col gap-2 overflow-y-auto border-l border-border p-2 pb-14">
          {panels.map(([value, title, Icon]) => (
            <Tooltip key={value} label={title} side="left">
              <Tab value={value} aria-label={title}
                className="size-10 shrink-0 justify-center rounded-xl p-0 hover:bg-subtle disabled:opacity-35 data-active:bg-accent-soft data-active:text-accent">
                <Icon className="size-5" strokeWidth={1.75} />
              </Tab>
            </Tooltip>
          ))}
        </BaseTabs.List>
        <div ref={panelRef} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <TabPanel keepMounted value="globals" className="flex min-h-0 min-w-0 flex-1 flex-col pt-0 [&[hidden]]:hidden">
          <PanelHeader title="Website-Informationen" description="Angaben für die ganze Website" />
          {globalPanel}
        </TabPanel>
        <TabPanel keepMounted value="collections" className="flex min-h-0 min-w-0 flex-1 flex-col pt-0 [&[hidden]]:hidden">
          <PanelHeader title="Sammlungen" description="Einträge Ihrer Website bearbeiten" />
          {config.collections.length ? (
            <div className="p-4">
              <Select aria-label="Sammlung auswählen" value={collectionKey} onValueChange={key => onCollectionChange(key)}
                items={config.collections.map(c => ({ value: c.key, label: c.label }))} />
            </div>
          ) : <p className="p-4 text-sm text-muted">Keine Sammlungen eingerichtet.</p>}
          {config.collections.filter(c => c.key === collectionKey).map(c => (
              <SourceEntries returnParams={returnParams} resumeScroll={resumeScroll} key={c.key} collection={c} standalone entryId={entryId} onEntry={id => onCollectionChange(c.key, id)} />
          ))}
        </TabPanel>
        <TabPanel value="seo" className="flex min-h-0 min-w-0 flex-1 flex-col pt-0">
          <PanelHeader title="SEO" description="Sichtbarkeit in Suchmaschinen" />
          {seoPanel}
        </TabPanel>
        <TabPanel value="pages" className="flex min-h-0 min-w-0 flex-1 flex-col pt-0">
          <PanelHeader title="Seiten" description="Alle Seiten Ihrer Website" count={pages.length} />
          <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
            {pages.map(item => (
              <div key={item.name} className={cn("flex h-14 shrink-0 items-center gap-1 rounded-xl pr-1.5 pl-3 transition-colors", item.name === current ? "bg-accent-soft text-accent" : "hover:bg-subtle")}>
                <button type="button" aria-current={item.name === current ? "page" : undefined}
                  onClick={() => onPageSelect(item.name)} className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
                  <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg border bg-surface", item.name === current ? "border-accent/20 text-accent" : "border-border text-foreground")}>
                    <FileText className="size-[18px]" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{item.title || "Ohne Titel"}</span>
                    <span className="block truncate text-xs text-muted">{item.path}</span>
                  </span>
                  <StatusBadge status={item.status} />
                </button>
                {canSettings && (
                  <Menu>
                    <Tooltip label="Weitere Aktionen">
                      <MenuTrigger aria-label={`Aktionen für ${item.title}`} className={buttonStyles({ variant: "ghost", size: "icon", className: rowButton })}>
                        <EllipsisVertical strokeWidth={1.75} />
                      </MenuTrigger>
                    </Tooltip>
                    <MenuContent>
                      <MenuItem icon={FileCog} onClick={() => onPageSettings(item.name)}>Seiteneinstellungen</MenuItem>
                    </MenuContent>
                  </Menu>
                )}
              </div>
            ))}
          </div>
          {canCreate && (
            <div className="border-t border-border p-4 [&>button]:w-full">
              <NewPageDialog trigger={<><Plus />Seite hinzufügen</>} onCreated={onPageSelect} />
            </div>
          )}
        </TabPanel>

        <TabPanel value="blocks" className="flex min-h-0 min-w-0 flex-1 flex-col pt-0">
          {active === "properties" && selected ? (
            <>
              <div className="flex items-center gap-2 border-b border-border py-3 pr-6 pl-3">
                <Tooltip label="Alle Seitenbereiche">
                  <Button variant="ghost" size="icon" className="size-9 shrink-0 rounded-lg" aria-label="Alle Seitenbereiche" onClick={() => onTabChange("blocks")}>
                    <ArrowLeft className="size-4" />
                  </Button>
                </Tooltip>
                <h2 className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight">{label(selected)}</h2>
                <span className="shrink-0 text-sm text-muted tabular-nums">
                  {blocks.indexOf(selected) + 1} von {blocks.length}
                </span>
              </div>

                <div ref={focusRef} key={`${selected.id}-${revision}`} className="min-h-0 flex-1 overflow-y-auto [&>:not(:first-child)]:p-5">
                  <div className="grid gap-1 p-3">
                    <VariableSources value={sources}>
                      {groups.map(group => (
                        <EditorAccordion target={JSON.stringify({ blockId: selected.id, field: group.fields[0].name })} onShow={() => onShowField(selected.id, group.fields[0].name)} fieldType={group.fields[0].type} key={group.key} name={accordionName} title={group.title}>
                          <div inert={!canEdit} className="flex flex-col gap-5">
                            {group.fields.map(field => (
                              <div key={field.name} data-focus-path={field.name} className={field.type === "boolean" ? undefined : "editor-accordion-field"}>
                                <FieldInput
                                  key={fieldRevs[`${selected.id}:${field.name}`] ?? 0}
                                  field={field}
                                  value={selected[field.name]}
                                  onChange={value => onFieldChange(selected.id, field.name, value)}
                                  marks={marks}
                                  compact
                                />
                              </div>
                            ))}
                          </div>
                        </EditorAccordion>
                      ))}
                    </VariableSources>
                  </div>
                  {def?.source?.kind === "collection" && sourceCollection ? (
                    <SourceEntries
                      returnParams={returnParams} resumeScroll={resumeScroll}
                      key={sourceCollection.key}
                      collection={sourceCollection}
                      onEntry={id => onCollectionChange(sourceCollection.key, id)}
                      value={selected.entries}
                      onChange={(value) => onFieldChange(selected.id, "entries", value)}
                      canEdit={canEdit}
                    />
                  ) : (
                    def?.source && <SourceCard source={def.source} onOpenGlobal={onOpenGlobal} />
                  )}
                  {!def && (
                    <p className="text-[15px] text-muted">
                      Den Blocktyp „{selected.type}“ gibt es nicht in der kern.config.yaml. Er kann hier nicht bearbeitet werden.
                    </p>
                  )}
                </div>

              {canEdit && (
                <div className="border-t border-border p-4">
                  <Button variant="ghost" className="w-full text-danger hover:bg-danger-soft" onClick={() => askRemove(selected)}>
                    <Trash2 />
                    Seitenbereich entfernen
                  </Button>
                </div>
              )}
            </>
          ) : (
            <>
              <PanelHeader title="Seitenbereiche" description="Abschnitte der aktuellen Seite" count={blocks.length} />
              <div className="flex-1 overflow-y-auto p-3">
                {canEdit ? <BlockOutline
                  blocks={blocks}
                  defs={defs}
                  selectedId={selected?.id ?? null}
                  onSelect={onSelect}
                  onOpen={onOpen}
                  onMove={onMove}
                  onDuplicate={onDuplicate}
                  onRemove={(id) => askRemove(blocks.find((b) => b.id === id))}
                /> : blocks.map(b => <Button key={b.id} className="w-full justify-start" variant="ghost" onClick={() => onOpen(b.id)}>{label(b)}</Button>)}
              </div>
              {canEdit && (
                <div className="border-t border-border p-4">
                  <AddBlockDialog blocks={blockDefs} onAdd={onAdd} className="w-full" />
                </div>
              )}
            </>
          )}
        </TabPanel>

        <TabPanel value="page" className="flex min-h-0 min-w-0 flex-1 flex-col pt-0">
          <PanelHeader title="Seiteneinstellungen" description="Titel, Adresse und Suchvorschau" />
          <div ref={pageRef} inert={!canEdit || !canSettings} key={revision} className="min-h-0 flex-1 divide-y divide-border overflow-y-auto [&>*]:px-6 [&>*]:py-5">
            {pageFields
              .filter((f) => f.name !== "path" || page.path !== "/")
              .map((field) => (
                <FieldInput
                  key={field.name}
                  field={field}
                  value={page[field.name]}
                  onChange={(value) => onPageChange(field.name as "title" | "path", typeof value === "string" ? value : "")}
                  compact
                />
              ))}
            {page.path === "/" && <p className="text-sm text-muted">Das ist die Startseite. Ihr Pfad ist immer „/“.</p>}
            <h2 className="text-lg font-semibold tracking-tight">Suchmaschinen</h2>
            {seoFields.map((field) => (
              <div key={field.name} data-seo-field={field.name}>
              <FieldInput
                field={field}
                value={page.seo?.[field.name as keyof PageSeo] ?? (field.type === "boolean" ? false : "")}
                onChange={(value) => onSeoChange(field.name as keyof PageSeo, value)}
                compact
              />
              </div>
            ))}
            <p className="text-sm text-muted">Gespeichert wird zusammen mit der Seite.</p>
          </div>
        </TabPanel>

          {panelTransition && (
            <PanelTransition key={panelTransition.id} active={panelTransition.target} section={panelTransition.target === "properties" ? defs.get(panelTransition.blockType ?? selected?.type ?? "") : undefined} />
          )}
        </div>
      </Tabs>

      <ConfirmDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={`Seitenbereich „${label(pendingRemove)}“ entfernen?`}
        description="Der Seitenbereich verschwindet aus dem Entwurf. Endgültig wird es erst mit „Speichern“."
        confirmLabel="Entfernen"
        danger
        onConfirm={() => {
          if (!pendingRemove) return;
          onRemove(pendingRemove.id);
          toast.success(`Seitenbereich „${label(pendingRemove)}“ entfernt`);
        }}
      />
    </Root>
  );
}

/** Slide-over for the sidebar below 1024 px, styled like the app's mobile navigation. */
export function SidebarDrawer({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal keepMounted>
        <BaseDialog.Backdrop className="fixed inset-0 z-50 bg-backdrop/30 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <BaseDialog.Popup className="fixed inset-y-0 right-0 z-50 flex w-[min(26rem,calc(100vw-2rem))] flex-col bg-surface shadow-popover outline-none transition-transform duration-200 ease-out data-ending-style:translate-x-full data-starting-style:translate-x-full">
          <BaseDialog.Title className="sr-only">Eigenschaften und Seitenbereiche</BaseDialog.Title>
          <Tooltip label="Schließen">
            <BaseDialog.Close
              aria-label="Schließen"
              className={buttonStyles({ variant: "ghost", size: "icon", className: "absolute bottom-2 right-2 z-10 size-10 bg-surface" })}
            >
              <X strokeWidth={1.75} />
            </BaseDialog.Close>
          </Tooltip>
          {children}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

/** For blocks that show entries of a collection or a global: where to edit that content. */
function SourceCard({ source, onOpenGlobal }: { source: NonNullable<BlockDef["source"]>; onOpenGlobal: (key: string) => void }) {
  const { config } = useKern();
  const target = source.kind === "collection" ? config.collections.find((c) => c.key === source.key) : config.globals.find((g) => g.key === source.key);
  if (!target) return null;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-subtle/50 p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface">
          <BlockIcon name={target.icon} className="size-[18px]" strokeWidth={1.75} />
        </span>
        <p className="text-sm leading-relaxed text-muted">
          {source.kind === "collection" ? (
            <>
              Die Einträge kommen aus <span className="font-medium text-foreground">„{target.label}“</span>. Neue Einträge erscheinen hier automatisch.
            </>
          ) : (
            <>
              Der Inhalt kommt aus <span className="font-medium text-foreground">„{target.label}“</span> und gilt für die ganze Website.
            </>
          )}
        </p>
      </div>
      {source.kind === "collection" ? (
        // A full navigation, so the editor can warn about unsaved changes.
        <a href={`/collections/${source.key}`} className={buttonStyles({ variant: "secondary", size: "sm", className: "w-full" })}>
          {target.label} bearbeiten
          <ArrowUpRight />
        </a>
      ) : (
        <Button variant="secondary" size="sm" className="w-full" onClick={() => onOpenGlobal(source.key)}>
          <Pencil />
          {target.label} bearbeiten
        </Button>
      )}
    </div>
  );
}
