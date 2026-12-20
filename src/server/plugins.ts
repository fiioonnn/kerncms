import "server-only";
import { mkdirSync, existsSync, readdirSync, readFileSync, writeFileSync, renameSync, unlinkSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { PluginManifest } from "@/lib/plugins";
import { pluginCatalog } from "./plugin-catalog";
import { DATA_DIR } from "./git";

type PluginRecord = { id: string; createdAt: string; data: Record<string, string> };

function directory(siteId: string, id: string) {
  if (!/^[\w-]+$/.test(siteId) || !/^[a-z][a-z0-9-]{0,47}$/.test(id)) throw new Error("Unbekanntes Plugin.");
  return path.join(DATA_DIR, "sites", siteId, "plugins", id);
}

export function installedPlugins(siteId: string) {
  return pluginCatalog().flatMap(p => {
    const file = path.join(directory(siteId, p.id), "installed.json");
    if (!existsSync(file)) return [];
    return [p.script === "package" ? JSON.parse(readFileSync(file, "utf8")) as PluginManifest : p];
  });
}

export function setPluginInstalled(siteId: string, id: string, enabled: boolean, manifest: PluginManifest) {
  const dir = directory(siteId, id);
  const marker = path.join(dir, "installed.json");
  if (enabled) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(marker, JSON.stringify(manifest), { flag: "wx", mode: 0o600 });
  } else unlinkSync(marker);
}

function recordsDir(siteId: string, id: string) {
  if (!installedPlugins(siteId).some(p => p.id === id)) throw new Error("Plugin ist nicht installiert.");
  return directory(siteId, id);
}

export function pluginRecords(siteId: string, id: string): PluginRecord[] {
  const dir = recordsDir(siteId, id);
  return readdirSync(dir).filter(name => name.endsWith(".record"))
    .map(name => JSON.parse(readFileSync(path.join(dir, name), "utf8")) as PluginRecord)
    .sort((a,b) => b.createdAt.localeCompare(a.createdAt));
}

export function addPluginRecord(siteId: string, id: string, data: Record<string,string>) {
  const dir = recordsDir(siteId, id);
  const record = { id: randomUUID(), createdAt: new Date().toISOString(), data };
  const file = path.join(dir, record.id);
  writeFileSync(file, JSON.stringify(record), { flag: "wx", mode: 0o600 });
  renameSync(file, file + ".record");
  return record;
}

export function clearPluginRecords(siteId: string, id: string) {
  const dir = directory(siteId, id);
  for (const name of readdirSync(dir)) if (name.endsWith(".record")) unlinkSync(path.join(dir, name));
}

export function approvedPluginScopes(siteId: string, id: string) {
  const marker = path.join(recordsDir(siteId, id), "installed.json");
  const saved = JSON.parse(readFileSync(marker, "utf8"));
  const plugin = installedPlugins(siteId).find(p => p.id === id);
  if (!plugin || saved.id !== id || saved.version !== plugin.version) return [];
  // The initial 1.0.0 installer persisted the approved labels before scope IDs existed.
  if (saved.scopes === undefined && (id === "test-kit" || id === "booking") && saved.version === "1.0.0" &&
      JSON.stringify(saved.permissions) === JSON.stringify(plugin.permissions)) {
    if (id === "booking") return plugin.scopes.filter(scope => scope === "storage");
    return plugin.scopes.filter(scope => ["site", "customer", "pages", "entries", "globals", "media", "team", "forms", "storage"].includes(scope));
  }
  if (!Array.isArray(saved.scopes)) return [];
  return plugin.scopes.filter(scope => saved.scopes.includes(scope));
}

export function removePluginRecord(siteId: string, id: string, recordId: string) {
  if (!/^[a-f0-9-]{36}$/.test(recordId)) throw new Error("Ungültige Datensatz-ID.");
  unlinkSync(path.join(recordsDir(siteId, id), recordId + ".record"));
}
