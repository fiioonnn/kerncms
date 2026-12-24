import type { FieldDef, KernConfig } from "./kern-types";
import { formatFieldValue } from "../components/collections/format";

export type Comparison = {
  field: string;
  before: string | null;
  after: string | null;
  image?: boolean;
};

const labels = new Map(Object.entries({
  title: "Titel", path: "Adresse", seo: "Suchmaschinen", description: "Beschreibung", image: "Bild",
  noindex: "Aus der Suche ausblenden", body: "Inhalt", blocks: "Abschnitte", type: "Typ", url: "Link",
  newTab: "In neuem Tab öffnen", entries: "Einträge", hidden: "Ausgeblendet", order: "Reihenfolge",
  from: "Von", to: "Nach", status: "Status",
}));

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function display(value: unknown, field?: FieldDef) {
  if (value === undefined) return null;
  if (value === null || value === "") return "Leer";
  if (typeof value === "boolean") return value ? "Ja" : "Nein";
  if (field?.type === "tags" && Array.isArray(value)) return value.join(", ") || "Leer";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  if (field && field.type !== "image" && field.type !== "video") return formatFieldValue(field, value) || String(value);
  return String(value);
}

/** Compare CMS fields by label. Match blocks by their stable IDs so an insertion doesn't change every subsequent field. */
export function compareFields(config: KernConfig, file: string, before: unknown, after: unknown): Comparison[] {
  const result: Comparison[] = [];
  const fields = config.globals.find((g) => g.path === file)?.fields
    ?? config.collections.find((c) => file.startsWith(c.path + "/"))?.fields;
  const visit = (a: unknown, b: unknown, names: string[], defs?: FieldDef[], field?: FieldDef) => {
    if (Object.is(a, b)) return;
    if (names.length > 32 || result.length > 500) throw new Error("Zu viele Änderungen für die Feldansicht.");
    if ((record(a) || a === undefined) && (record(b) || b === undefined)) {
      const left = a ?? {};
      const right = b ?? {};
      for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
        const def = defs?.find((f) => f.name === key);
        const old = Object.hasOwn(left, key) ? left[key] : undefined;
        const next = Object.hasOwn(right, key) ? right[key] : undefined;
        if ((key === "blocks" || def?.type === "blocks") && (Array.isArray(old) || old === undefined) && (Array.isArray(next) || next === undefined)) {
          const previous = old ?? [];
          const current = next ?? [];
          const byId = (list: unknown[]) => new Map(list.filter(record).map((block) => [block.id, block]));
          const x = byId(previous);
          const y = byId(current);
          if (x.size === previous.length && y.size === current.length && !x.has(undefined) && !y.has(undefined)) {
            const oldOrder = [...x.keys()].filter((id) => y.has(id));
            const newOrder = [...y.keys()].filter((id) => x.has(id));
            const positions = new Map(newOrder.map((id, i) => [id, i]));
            for (const [i, id] of oldOrder.entries()) {
              if (positions.get(id) !== i) {
                const label = config.blocks.find((block) => block.type === y.get(id)?.type)?.label ?? "Abschnitt";
                result.push({ field: label + " · Position", before: String(previous.indexOf(x.get(id)) + 1), after: String(current.indexOf(y.get(id)) + 1) });
              }
            }
            for (const id of new Set([...y.keys(), ...x.keys()])) {
              const first = x.get(id);
              const last = y.get(id);
              const type = last?.type ?? first?.type;
              const block = config.blocks.find((def) => def.type === type);
              const index = last ? current.indexOf(last) : previous.indexOf(first);
              const section = [...names, (block?.label ?? "Abschnitt") + " " + (index + 1)];
              if (!first || !last) {
                result.push({ field: section.join(" · "), before: first ? "Vorhanden" : null, after: last ? "Neu hinzugefügt" : null });
              }
              const content = (item?: Record<string, unknown>) => item && Object.fromEntries(
                Object.entries(item).filter(([k]) => k !== "id" && (k !== "type" || (first && last))),
              );
              visit(content(first), content(last), section, block?.fields);
            }
            continue;
          }
        }
        visit(old, next, [...names, def?.label ?? labels.get(key) ?? key], def?.fields, def);
      }
      return;
    }
    if ((Array.isArray(a) || a === undefined) && (Array.isArray(b) || b === undefined) && field?.type !== "tags") {
      const first = a ?? [];
      const last = b ?? [];
      for (let i = 0; i < Math.max(first.length, last.length); i++) visit(first[i], last[i], [...names, String(i + 1)], defs);
      return;
    }
    let left = display(a, field);
    let right = display(b, field);
    if (left === right) {
      // Preserve formatting-only edits, links and changes to paths with the same filename.
      left = a === undefined ? null : typeof a === "string" ? a : JSON.stringify(a);
      right = b === undefined ? null : typeof b === "string" ? b : JSON.stringify(b);
    }
    if (left !== right) result.push({ field: names.join(" · ") || "Inhalt", before: left, after: right });
  };
  visit(before, after, [], fields);
  return result;
}
