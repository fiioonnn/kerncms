"use client";

import { Combobox } from "@base-ui/react/combobox";
import { ChevronDown, Search } from "lucide-react";

import { controlStyles } from "./field";
import { cn } from "@/lib/utils";

type Option = { label: string; value: string; hint?: string; keywords?: string };

export function SearchSelect({ items, label, onSelect }: {
  items: Option[]; label: string; onSelect: (item: Option) => void;
}) {
  return (
    <Combobox.Root<Option>
      items={items}
      value={null}
      autoHighlight
      filter={(item, query) => [item.label, item.hint, item.keywords].join(" ").toLowerCase().includes(query.trim().toLowerCase())}
      onValueChange={(item) => { if (item) onSelect(item); }}
    >
      <Combobox.InputGroup className={cn(controlStyles, "flex h-11 min-w-0 items-center gap-2 pl-3 pr-0")}>
        <Search className="size-4 shrink-0 text-muted" />
        <Combobox.Input aria-label={label} placeholder={label} className="min-w-0 flex-1 text-[15px] outline-none placeholder:text-muted" />
        <Combobox.Trigger aria-label={label + " – Auswahl öffnen"} className="flex size-10 items-center justify-center text-muted">
          <ChevronDown className="size-4" />
        </Combobox.Trigger>
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={6} className="z-[70] w-(--anchor-width)">
          <Combobox.Popup className="overflow-hidden rounded-xl border border-border bg-surface shadow-popover">
            <Combobox.Empty className="p-3 text-sm text-muted empty:hidden">Keine Treffer</Combobox.Empty>
            <Combobox.List className="max-h-[min(20rem,var(--available-height))] overflow-y-auto p-1 empty:hidden">
              {(item: Option) => (
                <Combobox.Item key={item.value} value={item} className="flex cursor-pointer flex-col rounded-lg px-3 py-2 text-[15px] outline-none placeholder:text-muted data-highlighted:bg-accent-soft data-highlighted:text-accent">
                  {item.label}
                  {item.hint && <span className="text-xs text-muted">{item.hint}</span>}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
