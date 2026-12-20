"use client";

import { PluginBadge } from "@/components/kern/plugin-badge";

import { createContext, use, useState } from "react";
import { Braces, Search, Plus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/overlay";
import type { GlobalDef } from "@/lib/kern-types";

export const VariableSources = createContext<GlobalDef[]>([]);

export function VariableMenu({ insert }: { insert: (token: string) => void }) {
  const sources = use(VariableSources);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const terms = query.toLowerCase().trim().split(/\s+/);
  const matches = sources.map(group => ({
    ...group,
    fields: group.fields.filter(field => {
      const text = [group.label, field.label, "{{" + group.key + "." + field.name + "}}"].join(" ").toLowerCase();
      return terms.every(term => text.includes(term));
    }),
  })).filter(group => group.fields.length);
  function choose(token: string) {
    setOpen(false);
    insert(token);
  }
  if (!sources.length) return null;
  return (
    <Popover open={open} onOpenChange={next => {
      if (next) setQuery("");
      setOpen(next);
    }}>
      <PopoverTrigger type="button" className="inline-flex w-fit items-center gap-1 rounded px-1 text-xs text-muted hover:bg-subtle hover:text-foreground focus-visible:outline-accent">
        <Braces className="size-4" /> Variable einfügen
      </PopoverTrigger>
      <PopoverContent align="start" className="flex max-h-[min(60vh,var(--available-height))] w-80 max-w-[90vw] flex-col overflow-hidden">
        <div className="border-b border-border p-3">
          <label className="flex items-center gap-2 rounded-lg border border-border px-3 focus-within:border-accent">
            <Search aria-hidden className="size-4 text-muted" />
            <input
              type="search"
              aria-label="Variable suchen"
              placeholder="Variable suchen …"
              className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
              value={query}
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                const first = matches[0];
                if (first) choose("{{" + first.key + "." + first.fields[0].name + "}}");
              }}
            />
          </label>
          <p className="mt-2 text-xs text-muted">Eine Angabe auswählen. Der Wert wird auf der Website automatisch eingesetzt.</p>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-1">
          {!matches.length && <p role="status" className="p-3 text-sm text-muted">Keine Variable gefunden.</p>}
          {matches.map(group => (
            <section key={group.key} className="border-b border-border pb-1 last:border-none">
              <h3 className="px-3 pt-3 pb-1 text-xs font-medium text-muted">{group.label}</h3>
              {group.fields.map(field => (
                <button
                  key={field.name}
                  type="button"
                  onClick={() => choose("{{" + group.key + "." + field.name + "}}")}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-subtle focus-visible:bg-accent-soft focus-visible:text-accent"
                >
                  <span className="truncate">{field.label}</span>
                  <PluginBadge name={group.pluginName} />
                  <Plus aria-hidden className="ml-auto size-4 shrink-0 text-muted" />
                </button>
              ))}
            </section>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
