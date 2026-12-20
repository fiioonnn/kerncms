"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { lstat, readFile, readdir, realpath, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { pluginCatalog } from "../plugin-catalog";
import { stripPluginContent } from "@/lib/plugins";
import { run } from "../action";
import { ForbiddenError, getWorkspace } from "../sites";
import { commit, git, uncommittedFiles, withSiteLock } from "../git";
import { formatJson, pageFile, pageNameForPath, readLayout, safeJoin } from "../content";
import { clearPluginRecords, installedPlugins, setPluginInstalled } from "../plugins";
import { pluginRuntimePaths, syncPluginRuntime } from "../plugin-runtime";
import { variableRuntimePaths } from "../system-variables";
import { restartPreviewFor } from "../preview";

async function change(id: string, siteId: string, install: boolean, version?: string) {
  return run(async () => {
    const { site, user, config, dir } = await getWorkspace();
    if (site.id !== siteId || !user.canManagePlugins) throw new ForbiddenError();

    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
    const proto = h.get("x-forwarded-proto") ?? "http";
    const url = process.env.KERN_PUBLIC_URL ?? `${proto}://${host}`;
    await withSiteLock(site.id, async () => {
      const installed = installedPlugins(site.id);
      const plugin = (install ? pluginCatalog() : installed).find(p => p.id === id);
      if (!plugin || (install && plugin.version !== version)) throw new Error("Plugin-Version geändert. Bitte neu laden.");
      const plugins = install ? [...installed, plugin] : installed;
      const current = installed.map(p => p.id);
      if (current.includes(id) === install) throw new Error("Der Installationsstatus hat sich geändert. Bitte neu laden.");
      const next = install ? [...current, id] : current.filter(k => k !== id);
      if (install && (plugin.blocks.some(b => config.blocks.some(c => c.type === b.type)) ||
        plugin.variables.some(v => config.globals.some(g => g.key === v.key)))) {
        throw new Error("Ein Seitenbereich oder eine Variable ist bereits belegt.");
      }
      const root = await realpath(dir);
      const originals = new Map<string, string | null>();
      const changes = new Map<string, string | null>();
      async function snapshot(rel: string) {
        const file = safeJoin(root, rel);
        try {
          if (await realpath(path.dirname(file)) !== path.dirname(file)) throw new Error("Verlinkte Plugin-Pfade sind nicht erlaubt.");
          if (!(await lstat(file)).isFile() || await realpath(file) !== file) throw new Error("Verlinkte Dateien sind nicht erlaubt.");
          const contents = await readFile(file, "utf8");
          originals.set(rel, contents);
          return contents;
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
          originals.set(rel, null);
          return null;
        }
      }
      const runtimePaths = [...pluginRuntimePaths(plugins.map(p => p.id), plugins), ...await variableRuntimePaths(dir)];
      for (const rel of runtimePaths) await snapshot(rel);
      const pages = new Map(plugin.pages.map(p => [pageFile(config, pageNameForPath(p.path)), p]));
      const files = new Set<string>();
      async function collect(folder: string, ext: string) {
        const names = await readdir(safeJoin(root, folder)).catch(error => {
          if (error.code === "ENOENT") return [];
          throw error;
        });
        for (const file of names) {
          if (file.endsWith(ext)) files.add(path.posix.join(folder, file));
        }
      }
      await collect(config.pages.path, ".json");
      if (!install) {
        for (const group of config.globals) if (group.path) files.add(group.path);
        for (const c of config.collections) await collect(c.path, "." + c.format);
      }
      for (const rel of files) {
        const raw = await snapshot(rel);
        if (raw === null) continue;
        if (rel.endsWith(".md")) {
          const cleaned = stripPluginContent(raw, plugin) as string;
          if (cleaned !== raw) changes.set(rel, cleaned);
          continue;
        }
        const data = JSON.parse(raw);
        if (install) {
          if (pages.has(rel) || plugin.pages.some(p => p.path === data.path)) throw new Error("Die Plugin-Seite ist bereits belegt.");
        } else if (pages.has(rel) && data.kernPlugin === id) {
          changes.set(rel, null);
        } else {
          const cleaned = stripPluginContent(data, plugin);
          if (!isDeepStrictEqual(cleaned, data)) changes.set(rel, formatJson(cleaned, readLayout(raw)) + "\n");
        }
      }
      if (install) for (const [file, page] of pages) {
        if (await snapshot(file) !== null) throw new Error("Die Plugin-Seite ist bereits belegt.");
        changes.set(file, formatJson({ ...page, kernPlugin: id }) + "\n");
      }
      const affected = new Set([...runtimePaths, ...changes.keys()]);
      if ((await uncommittedFiles(dir)).some(f => affected.has(f)) || (await git(dir, ["diff", "--cached", "--name-only"])).trim()) {
        throw new Error("Bitte speichern Sie zuerst die offenen Änderungen an den betroffenen Dateien.");
      }
      async function write(rel: string, value: string | null) {
        const file = safeJoin(root, rel);
        if (value !== null) return writeFile(file, value);
        await unlink(file).catch(err => { if (err.code !== "ENOENT") throw err; });
      }
      let toggled = false;
      try {
        const runtime = await syncPluginRuntime(dir, next, site.publicKey, url, plugins);
        for (const [file, value] of changes) await write(file, value);
        setPluginInstalled(site.id, id, install, plugin);
        toggled = true;
        await commit(dir, plugin.name + (install ? " installiert" : " deinstalliert"), { name: user.name, email: user.email }, [...runtime, ...changes.keys()]);
      } catch (error) {
        if (toggled) setPluginInstalled(site.id, id, !install, plugin);
        for (const rel of affected) await write(rel, originals.get(rel) ?? null);
        await git(dir, ["--literal-pathspecs", "reset", "-q", "HEAD", "--", ...affected]).catch(() => {});
        throw error;
      }
      if (!install) clearPluginRecords(site.id, id);
    });
    revalidatePath("/", "layout");
    await restartPreviewFor(site.id).catch(error => console.error("Plugin preview", error));
    return null;
  });
}

export async function installPlugin(id: string, siteId: string, version: string) { return change(id, siteId, true, version); }
export async function uninstallPlugin(id: string, siteId: string) { return change(id, siteId, false); }
