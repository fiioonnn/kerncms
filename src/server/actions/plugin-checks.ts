"use server";

import { run } from "../action";
import { pluginApi } from "../plugin-api";

export async function runPluginChecks() {
  return run(async () => {
    const api = await pluginApi("test-kit");
    const checks: {label: string; ok: boolean; detail: string}[] = [];
    async function check(label: string, test: () => Promise<string> | string) {
      try {
        const detail = await test();
        checks.push({ label, ok: true, detail });
      } catch {
        checks.push({ label, ok: false, detail: "Zugriff oder Prüfung fehlgeschlagen" });
      }
    }
    await check("Website", () => {
      if (!api.website().id) throw new Error();
      return "Aktuelle Website erkannt";
    });
    await check("Kunde", async () => (await api.customer()) ? "Kunde verknüpft" : "Kein Kunde zugeordnet");
    await check("Testseite", async () => {
      const page = (await api.pages.list()).find(item => item.path === "/plugin-test");
      if (!page || !(await api.pages.read(page.name)).blocks.some(b => b.type === "test-kit")) throw new Error();
      return "Testbereich auf der Testseite gefunden";
    });
    await check("Seitenbereiche", () => {
      const block = api.blocks.create("test-kit");
      if (!block.id || !block.title) throw new Error();
      return "Testbereich im Speicher erstellt";
    });
    await check("Website-Informationen", async () => (await api.globals.list()).length + " Bereiche");
    await check("Sammlungen", async () => {
      const collections = api.collections.list();
      for (const c of collections) await api.collections.entries(c.key);
      return collections.length + " Sammlungen";
    });
    await check("Medien", async () => (await api.media()).length + " Dateien");
    await check("Team", async () => (await api.team()).members.length + " Mitglieder");
    await check("Formulare", async () => (await api.forms()).forms.length + " Formulare");
    await check("Plugin-Speicher", () => {
      const record = api.storage.add({ name: "Selbsttest" });
      try {
        if (!api.storage.list().some(item => item.id === record.id)) throw new Error();
      } finally {
        api.storage.remove(record.id);
      }
      return "Testdatensatz geschrieben, gelesen und entfernt";
    });
    return checks;
  });
}

export async function addTestRecord(input: string) {
  return run(async () => {
    const api = await pluginApi("test-kit");
    if (typeof input !== "string" || !input.trim() || input.length > 120) throw new Error("Bitte geben Sie bis zu 120 Zeichen ein.");
    api.storage.add({ message: input.trim() });
    return null;
  });
}
