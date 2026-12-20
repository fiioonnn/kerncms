import assert from "node:assert/strict";
import test from "node:test";
import { compareFields } from "../src/lib/content-comparison";
import type { KernConfig } from "../src/lib/kern-types";

const config = {
  blocks: [{ type: "hero", label: "Intro", fields: [{ name: "heading", label: "Überschrift", type: "inline" }] }],
  globals: [{ path: "nav.json", fields: [{ name: "links", label: "Menü", type: "list", fields: [{ name: "text", label: "Linktext", type: "text" }] }] }],
  collections: [{ path: "news", fields: [{ name: "draft", label: "Entwurf", type: "boolean" }] }],
} as unknown as KernConfig;

const hero = { type: "hero", id: "123", heading: "<b>Willkommen</b>" };
const page = { title: "Startseite", blocks: [hero] };

test("Seiten zeigen nur bearbeitete Felder mit den Bezeichnungen des Editors", () => {
  const draft = { ...page, blocks: [{ ...hero, heading: "<b>Hallo</b>" }] };
  assert.deepEqual(compareFields(config, "index.json", page, draft), [
    { field: "Intro 1 · Überschrift", before: "Willkommen", after: "Hallo" },
  ]);
  assert.deepEqual(compareFields(config, "index.json", page, structuredClone(page)), []);
});

test("Neue und verschobene Abschnitte verändern keine unbeteiligten Inhalte", () => {
  const another = { ...hero, id: "456", heading: "Neu" };
  const draft = { ...page, blocks: [another, hero] };
  const changes = compareFields(config, "index.json", page, draft);
  assert.deepEqual(changes.map((c) => c.after), ["Neu hinzugefügt", "Neu"]);
  assert.deepEqual(compareFields(config, "index.json", draft, { ...page, blocks: [hero, another] }).map((c) => c.after), ["2", "1"]);
});

test("Formatierungsänderungen bleiben sichtbar", () => {
  const draft = { ...page, blocks: [{ ...hero, heading: "Willkommen" }] };
  assert.equal(compareFields(config, "index.json", page, draft)[0].before, "<b>Willkommen</b>");
});

test("Neue Menüeinträge und gelöschte Beiträge haben jeweils eine leere Seite", () => {
  assert.deepEqual(compareFields(config, "nav.json", undefined, { links: [{ text: "Kontakt" }] }), [
    { field: "Menü · 1 · Linktext", before: null, after: "Kontakt" },
  ]);
  assert.deepEqual(compareFields(config, "news/example.md", { draft: false, body: "Hallo" }, undefined), [
    { field: "Entwurf", before: "Nein", after: null },
    { field: "Inhalt", before: "Hallo", after: null },
  ]);
});
