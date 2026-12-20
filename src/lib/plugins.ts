import type { BlockDef, GlobalDef, PageData } from "./kern-types";

/** Reviewed, bundled first-party extensions only. Script names select bundled adapters. */
export type PluginScope = "site" | "customer" | "pages" | "entries" | "globals" | "media" | "team" | "forms" | "storage";

export type PluginManifest = {
  logo?: string;
  screenshots?: string[];
  details?: string;
  endpoint?: string;
  icon: string;
  scopes: PluginScope[];
  id: string;
  name: string;
  version: string;
  description: string;
  permissions: string[];
  blocks: BlockDef[];
  variables: GlobalDef[];
  pages: PageData[];
  script: string;
  recordLabels?: Record<string, string>;
};

export const plugins: PluginManifest[] = [{
  id: "booking", icon: "calendar",
  scopes: ["storage"],
  name: "Terminbuchung",
  version: "1.0.0",
  description: "Terminanfragen über die Website entgegennehmen und im CMS verwalten.",
  permissions: [
    "Seitenbereich und Terminseite hinzufügen",
    "Website-Variablen bereitstellen",
    "JavaScript auf der Website ausführen",
    "Name, E-Mail, Wunschtermin und Nachricht speichern",
    "Anfragen im CMS mit Nachrichten-Leserecht anzeigen",
  ],
  blocks: [{
    type: "booking-form", label: "Terminbuchung", description: "Formular für Terminanfragen",
    icon: "Calendar", source: null,
    fields: [{ name: "title", label: "Überschrift", type: "text", default: "Termin anfragen" }],
  }],
  variables: [{
    key: "booking", label: "Terminbuchung", icon: "Calendar", description: "Angaben zur Terminbuchung", path: "",
    fields: [{ name: "title", label: "Titel", type: "text", default: "Terminbuchung" }],
  }],
  pages: [{
    title: "Terminbuchung", path: "/terminbuchung", seo: {},
    blocks: [{ id: "booking-request", type: "booking-form", title: "Termin anfragen" }],
  }],
  script: "booking",
  recordLabels: { name: "Name", email: "E-Mail", date: "Wunschtermin", message: "Nachricht" },
}, {
  id: "test-kit", icon: "flask",
  scopes: ["site", "customer", "pages", "entries", "globals", "media", "team", "forms", "storage"],
  name: "Test-Plugin",
  description: "Testseite, Seitenbereich und Beispieldaten zum Prüfen der CMS-Schnittstellen.",
  version: "1.0.0",
  permissions: [
    "Website- und Kundendaten lesen",
    "Seiten, Seitenbereiche, Website-Informationen und Sammlungseinträge lesen und bearbeiten",
    "Teammitglieder und Rollen lesen",
    "Formulare und Nachrichten lesen",
    "Medien lesen",
    "Testseite und Seitenbereich hinzufügen",
    "Website-Variablen bereitstellen",
    "JavaScript auf der Website ausführen",
    "Eigene Testdaten speichern und lesen",
  ],
  blocks: [{
    type: "test-kit", label: "Testbereich", description: "Beispiel für einen Plugin-Seitenbereich",
    icon: "Puzzle", source: null,
    fields: [{ name: "title", label: "Überschrift", type: "text", default: "Plugin-Test" }],
  }],
  variables: [{
    key: "test-kit", label: "Test-Plugin", icon: "Puzzle", description: "Beispielvariable", path: "",
    fields: [{ name: "title", label: "Titel", type: "text", default: "Plugin-Test" }],
  }],
  pages: [{
    title: "Plugin-Test", path: "/plugin-test", seo: { noindex: true },
    blocks: [{ id: "test-kit-example", type: "test-kit", title: "Plugin-Test" }],
  }],
  script: "test-kit",
  recordLabels: { event: "Ereignis", name: "Name", message: "Nachricht" },
}];

export function stripPluginContent(value: unknown, plugin: PluginManifest): unknown {
  if (typeof value === "string") {
    return value.replace(/\{\{\s*([\w-]+)\.([\w-]+)\s*\}\}/g, (token, key, field) =>
      plugin.variables.some(v => v.key === key && v.fields.some(f => f.name === field)) ? "" : token);
  }
  if (Array.isArray(value)) {
    return value.filter(item => !(item && typeof item === "object" && typeof item.id === "string" &&
      plugin.blocks.some(b => item.type === b.type))).map(item => stripPluginContent(item, plugin));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stripPluginContent(v, plugin)]));
  }
  return value;
}
