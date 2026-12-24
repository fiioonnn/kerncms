"use client";

import { createContext, use, useEffect, useId, useState, type ReactNode } from "react";
import { AlignLeft, CalendarDays, Eye, ChevronDown, ChevronsUpDown, FileText, Film, Hash, ImageIcon, Layers, Link2, List, Mail, SlidersHorizontal, Tags, Type, TypeOutline } from "lucide-react";
import type { FieldType } from "@/lib/kern-types";

export const PreviewVisibility = createContext<((id: string, target: string, update: (outside: boolean) => void) => () => void) | null>(null);

const fieldIcons = {
  text: Type, email: Mail, textarea: AlignLeft, inline: TypeOutline,
  richtext: FileText, number: Hash, boolean: SlidersHorizontal, select: ChevronsUpDown,
  date: CalendarDays, image: ImageIcon, video: Film, link: Link2, tags: Tags, list: List, blocks: Layers,
} satisfies Record<FieldType, typeof Type>;

const key = "kern-editor-multiple-sections";
export const AccordionPreference = createContext<{ multiple: boolean; change: (value: boolean) => void }>({ multiple: false, change: () => {} });

export function EditorPreferences({ children }: { children: ReactNode }) {
  const [multiple, setMultiple] = useState(() => {
    try { return window.localStorage.getItem(key) === "true"; } catch { return false; }
  });
  function change(value: boolean) {
    setMultiple(value);
    try { window.localStorage.setItem(key, String(value)); } catch { /* Session only. */ }
  }
  return <AccordionPreference value={{ multiple, change }}>{children}</AccordionPreference>;
}

const lastOpened = new WeakMap<HTMLElement, HTMLDetailsElement>();

function revealAccordion(summary: HTMLElement) {
  const section = summary.closest("details");
  const panel = section?.closest<HTMLElement>(".overflow-y-auto");
  if (!section || !panel || section.open) return;
  lastOpened.set(panel, section);
  requestAnimationFrame(async () => {
    const transitions = panel.getAnimations({ subtree: true }).filter(animation =>
      animation instanceof CSSTransition && animation.transitionProperty === "height");
    await Promise.allSettled(transitions.map(animation => animation.finished));
    if (!section.isConnected || !section.open || lastOpened.get(panel) !== section) return;
    const top = panel.scrollTop + section.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    panel.scrollTo({
      top: Math.max(0, top - 24),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  });
}

export function EditorAccordion({ name, title, fieldType, children, target, onShow }: { target?: string; onShow?: () => void; fieldType: FieldType; name: string; title: string; children: ReactNode }) {
  const watch = use(PreviewVisibility);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [outside, setOutside] = useState<string | null>(null);
  useEffect(() => {
    if (open && watch && target) return watch(id, target, value => setOutside(value ? target : null));
  }, [open, target, id, watch]);
  const Icon = fieldIcons[fieldType];
  const { multiple } = use(AccordionPreference);
  return (
    <details onToggle={event => {
      setOpen(event.currentTarget.open);
      if (!event.currentTarget.open) setOutside(null);
    }} name={multiple ? undefined : name} className="group/field editor-field-group min-w-0 rounded-xl bg-surface transition-colors hover:bg-subtle open:bg-accent-soft open:hover:bg-accent-soft open:ring-1 open:ring-accent/15">
      <summary onClick={event => revealAccordion(event.currentTarget)} className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 rounded-xl group-open/field:rounded-b-none px-3 py-2 text-[15px] font-medium transition-colors group-open/field:text-accent focus-visible:outline-accent focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
        <Icon aria-hidden className="size-4 shrink-0 text-muted group-open/field:text-accent" />
        <span className="min-w-0 flex-1">{title}</span>
        {onShow && target && outside === target && (
          <button type="button" className="hidden shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-accent hover:bg-surface group-open/field:inline-flex"
            onClick={event => {
              event.preventDefault();
              event.stopPropagation();
              onShow();
            }}>
            <Eye aria-hidden className="size-4" /> Anzeigen
          </button>
        )}
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted transition-transform group-open/field:rotate-180" />
      </summary>
      <div className="px-3 pb-3 pt-1">{children}</div>
    </details>
  );
}
