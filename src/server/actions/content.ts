"use server";

import { installedPlugins } from "../plugins";
import { syncVariableRuntime } from "../system-variables";
import { isDeepStrictEqual } from "node:util";
import { can, mayChangeVersion } from "@/lib/permissions";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { collectionAppearance, trash } from "@/db/schema";
import { collectionColors, collectionIcons } from "@/lib/collection-appearance";
import type { BlockData, EntryValues, PageData, PageSeo, Redirect } from "@/lib/kern-types";
import { run } from "../action";
import { findCollection, findGlobal } from "../config";
import {
  entryFile,
  getChangeSet,
  isValidName,
  listEntries,
  normalizePath,
  pageFile,
  pageNameForPath,
  readEntry,
  readGlobal,
  readPage,
  removeFile,
  safeJoin,
  slugify,
  uniqueName,
  writeEntry,
  writeGlobal,
  writePage,
  writeRedirects,
} from "../content";
import { commit, discard, git, withSiteLock } from "../git";
import { ForbiddenError, getWorkspace, type Workspace } from "../sites";

async function variableFiles(ws: Workspace, data: unknown) {
  if (!/\{\{\s*system\./.test(JSON.stringify(data))) return [];
  return syncVariableRuntime(ws.dir, installedPlugins(ws.site.id).flatMap(plugin => plugin.variables));
}

function author(ws: Workspace) {
  return { name: ws.user.name, email: ws.user.email };
}

function refresh() {
  revalidatePath("/", "layout");
}

/* ---------- Pages ---------- */

export async function createPage(input: { title: string; path: string; copyFrom?: string }) {
  return run(async () => {
    const ws = await getWorkspace("pages.create");
    const urlPath = normalizePath(input.path || slugify(input.title));
    return withSiteLock(ws.site.id, async () => {
      const name = await uniqueName(ws.dir, ws.config.pages.path, pageNameForPath(urlPath), ".json");
      let blocks: BlockData[] = [];
      if (input.copyFrom && isValidName(input.copyFrom)) {
        const source = await readPage(ws.dir, ws.config, input.copyFrom);
        blocks = source.blocks.map((b) => ({ ...b, id: newBlockId() }));
      }
      const page = await writePage(ws.dir, ws.config, name, { title: input.title, path: urlPath, seo: {}, blocks });
      await commit(ws.dir, `Seite „${page.title}“ angelegt`, author(ws), [pageFile(ws.config, name)]);
      refresh();
      return { name, path: page.path };
    });
  });
}

function newBlockId() {
  return "b-" + Math.random().toString(36).slice(2, 7);
}

/** The page as it is on disk now, e.g. after the AI assistant changed it. Null when it was deleted. */
export async function loadPage(name: string) {
  return run(async () => {
    const ws = await getWorkspace();
    if (!isValidName(name)) throw new Error("Ungültiger Seitenname.");
    if (!existsSync(safeJoin(ws.dir, pageFile(ws.config, name)))) return null;
    const changes = await getChangeSet(ws.dir, ws.site.branch);
    const page = await readPage(ws.dir, ws.config, name);
    return { page, unsaved: changes.unsaved.has(pageFile(ws.config, name)) };
  });
}

async function editExistingPage(ws: Workspace, name: string, data: PageData) {
  const current = await readPage(ws.dir, ws.config, name);
  if (!can(ws, "pages.settings") && (current.title !== data.title || current.path !== data.path || !isDeepStrictEqual(current.seo, data.seo))) {
    throw new ForbiddenError("Du darfst die Seiteneinstellungen nicht ändern.");
  }
  return writePage(ws.dir, ws.config, name, { ...current, title: data.title, path: data.path, seo: data.seo, blocks: data.blocks });
}

/** Writes the page without committing, so the preview shows it. Used by the editor while typing. */
export async function writePageDraft(name: string, data: PageData) {
  return run(async () => {
    const ws = await getWorkspace("pages.edit");
    return withSiteLock(ws.site.id, async () => {
      await editExistingPage(ws, name, data);
      return null;
    });
  });
}

/** Writes and commits the page ("Speichern"). */
export async function savePage(name: string, data: PageData, message?: string) {
  return run(async () => {
    const ws = await getWorkspace("pages.edit");
    return withSiteLock(ws.site.id, async () => {
      const page = await editExistingPage(ws, name, data);
      const runtime = await variableFiles(ws, page.blocks);
      const sha = await commit(ws.dir, message?.trim() || `Seite „${page.title}“ bearbeitet`, author(ws), [pageFile(ws.config, name), ...runtime]);
      refresh();
      return { sha };
    });
  });
}

export async function updatePageSettings(name: string, input: { title: string; path: string; seo: PageSeo }) {
  return run(async () => {
    const ws = await getWorkspace("pages.settings");
    return withSiteLock(ws.site.id, async () => {
      const page = await readPage(ws.dir, ws.config, name);
      const next = await writePage(ws.dir, ws.config, name, { ...page, title: input.title, path: input.path, seo: input.seo });
      await commit(ws.dir, `Einstellungen von „${next.title}“ geändert`, author(ws), [pageFile(ws.config, name)]);
      refresh();
      return { path: next.path };
    });
  });
}

/** Throws away uncommitted edits of a page. */
export async function discardPage(name: string) {
  return run(async () => {
    const ws = await getWorkspace("draft.discard");
    if (!isValidName(name)) throw new Error("Ungültiger Seitenname.");
    return withSiteLock(ws.site.id, async () => {
      await discard(ws.dir, [pageFile(ws.config, name)]);
      refresh();
      return existsSync(safeJoin(ws.dir, pageFile(ws.config, name))) ? await readPage(ws.dir, ws.config, name) : null;
    });
  });
}

export async function duplicatePage(name: string) {
  return run(async () => {
    const ws = await getWorkspace("pages.create");
    const page = await readPage(ws.dir, ws.config, name);
    return withSiteLock(ws.site.id, async () => {
      const copyPath = page.path === "/" ? "/startseite-kopie" : `${page.path}-kopie`;
      const newName = await uniqueName(ws.dir, ws.config.pages.path, pageNameForPath(copyPath), ".json");
      let urlPath = copyPath;
      for (let i = 2; ; i++) {
        try {
          await writePage(ws.dir, ws.config, newName, {
            ...page,
            title: `${page.title} (Kopie)`,
            path: urlPath,
            blocks: page.blocks.map((b) => ({ ...b, id: newBlockId() })),
          });
          break;
        } catch (error) {
          if (i > 20 || !(error as Error).message.includes("gehört schon")) throw error;
          urlPath = `${copyPath}-${i}`;
        }
      }
      await commit(ws.dir, `Seite „${page.title}“ dupliziert`, author(ws), [pageFile(ws.config, newName)]);
      refresh();
      return { name: newName };
    });
  });
}

export async function deletePage(name: string) {
  return run(async () => {
    const ws = await getWorkspace("pages.delete");
    const page = await readPage(ws.dir, ws.config, name);
    if (page.path === "/") throw new Error("Die Startseite kann nicht gelöscht werden.");
    const rel = pageFile(ws.config, name);
    return withSiteLock(ws.site.id, async () => {
      const content = await readFile(safeJoin(ws.dir, rel), "utf8");
      await db.insert(trash).values({ siteId: ws.site.id, kind: "page", label: page.title, path: rel, content, meta: { url: page.path }, deletedBy: ws.user.id });
      await removeFile(ws.dir, rel);
      await commit(ws.dir, `Seite „${page.title}“ gelöscht`, author(ws), [rel]);
      refresh();
      return null;
    });
  });
}

/* ---------- Collection entries ---------- */

export async function saveEntry(collectionKey: string, id: string | null, values: EntryValues) {
  return run(async () => {
    const ws = await getWorkspace(id === null ? "entries.create" : "entries.edit");
    const collection = findCollection(ws.config, collectionKey);
    if (!collection) throw new Error("Unbekannte Sammlung.");
    return withSiteLock(ws.site.id, async () => {
      const title = String(values[collection.titleField] ?? "").replace(/<[^>]+>/g, "").trim();
      const entryId = id ?? (await uniqueName(ws.dir, collection.path, slugify(title) || collection.key, collection.format === "md" ? ".md" : ".json"));
      if (id && !existsSync(safeJoin(ws.dir, entryFile(collection, id)))) throw new Error("Diesen Eintrag gibt es nicht mehr.");
      await writeEntry(ws.dir, ws.config, collection, entryId, values);
      const verb = id ? "bearbeitet" : "angelegt";
      await commit(ws.dir, `${collection.singular} „${title || entryId}“ ${verb}`, author(ws), [entryFile(collection, entryId), ...await variableFiles(ws, values)]);
      refresh();
      return { id: entryId, values: await readEntry(ws.dir, collection, entryId) };
    });
  });
}

export async function resetEntryToLive(collectionKey: string, id: string, expected: EntryValues) {
  return run(async () => {
    const ws = await getWorkspace("entries.edit");
    const collection = findCollection(ws.config, collectionKey);
    if (!collection || typeof id !== "string" || !isValidName(id)) throw new Error("Unbekannter Eintrag.");
    const file = entryFile(collection, id);
    if (!mayChangeVersion(ws, file, "history.restore")) throw new ForbiddenError();
    return withSiteLock(ws.site.id, async () => {
      const changes = await getChangeSet(ws.dir, ws.site.branch);
      if (changes.unpublished.get(file) !== "M" || changes.unsaved.has(file) ||
          !isDeepStrictEqual(await readEntry(ws.dir, collection, id), expected)) {
        throw new Error("Der Eintrag hat sich geändert. Bitte lade die Seite neu.");
      }
      if ((await git(ws.dir, ["diff", "--cached", "--name-only"])).trim()) {
        throw new Error("Ein Speichervorgang ist noch offen. Bitte versuche es erneut.");
      }
      const live = (await git(ws.dir, ["rev-parse", ws.site.branch])).trim();
      const entry = await git(ws.dir, ["--literal-pathspecs", "ls-tree", "-z", live, "--", file]);
      if (!/^100(644|755) blob /.test(entry)) throw new Error("Keine Live-Version vorhanden.");
      await git(ws.dir, ["--literal-pathspecs", "checkout", live, "--", file]);
      await commit(ws.dir, `${collection.singular} auf Live-Version zurückgesetzt`, author(ws), [file]);
      refresh();
      return await readEntry(ws.dir, collection, id);
    });
  });
}

export async function duplicateEntry(collectionKey: string, id: string) {
  return run(async () => {
    const ws = await getWorkspace("entries.create");
    const collection = findCollection(ws.config, collectionKey);
    if (!collection) throw new Error("Unbekannte Sammlung.");
    const values = await readEntry(ws.dir, collection, id);
    const title = `${String(values[collection.titleField] ?? id)} (Kopie)`;
    return withSiteLock(ws.site.id, async () => {
      const newId = await uniqueName(ws.dir, collection.path, `${id}-kopie`, collection.format === "md" ? ".md" : ".json");
      await writeEntry(ws.dir, ws.config, collection, newId, { ...values, [collection.titleField]: title });
      await commit(ws.dir, `${collection.singular} „${title}“ angelegt`, author(ws), [entryFile(collection, newId)]);
      refresh();
      return { id: newId };
    });
  });
}

export async function deleteEntry(collectionKey: string, id: string) {
  return run(async () => {
    const ws = await getWorkspace("entries.delete");
    const collection = findCollection(ws.config, collectionKey);
    if (!collection) throw new Error("Unbekannte Sammlung.");
    const rel = entryFile(collection, id);
    const values = await readEntry(ws.dir, collection, id);
    const title = String(values[collection.titleField] ?? id);
    return withSiteLock(ws.site.id, async () => {
      const content = await readFile(safeJoin(ws.dir, rel), "utf8");
      await db.insert(trash).values({
        siteId: ws.site.id,
        kind: "entry",
        label: title,
        path: rel,
        content,
        meta: { collection: collection.key, collectionLabel: collection.label },
        deletedBy: ws.user.id,
      });
      await removeFile(ws.dir, rel);
      await commit(ws.dir, `${collection.singular} „${title}“ gelöscht`, author(ws), [rel]);
      refresh();
      return null;
    });
  });
}

export async function saveCollectionAppearance(siteId: string, collectionKey: string, icon: string | null, color: string) {
  return run(async () => {
    const ws = await getWorkspace("collections.style");
    if (ws.site.id !== siteId || !findCollection(ws.config, collectionKey)) throw new Error("Unbekannte Sammlung. Bitte lade die Seite neu.");
    if ((icon !== null && !Object.hasOwn(collectionIcons, icon)) || !Object.hasOwn(collectionColors, color)) {
      throw new Error("Wähle ein gültiges Symbol und eine Farbe aus.");
    }
    await db.insert(collectionAppearance)
      .values({ siteId, collectionKey, icon, color })
      .onConflictDoUpdate({ target: [collectionAppearance.siteId, collectionAppearance.collectionKey], set: { icon, color } });
    revalidatePath("/collections");
    return null;
  });
}

/** Entries of a collection in its default order, e.g. for a block that shows them. */
export async function loadEntries(collectionKey: string) {
  return run(async () => {
    const ws = await getWorkspace();
    const collection = findCollection(ws.config, collectionKey);
    if (!collection) throw new Error("Unbekannte Sammlung.");
    const entries = await listEntries(ws.dir, collection, await getChangeSet(ws.dir, ws.site.branch));
    return entries.map(({ id, values, status }) => ({ id, values, status }));
  });
}

/* ---------- Globals and redirects ---------- */

/** Current values of a global, e.g. to edit it from the visual editor. */
export async function loadGlobal(key: string) {
  return run(async () => {
    const ws = await getWorkspace();
    const global = findGlobal(ws.config, key);
    if (!global) throw new Error("Unbekannter Bereich.");
    return { values: await readGlobal(ws.dir, global) };
  });
}

export async function saveGlobal(key: string, values: EntryValues) {
  return run(async () => {
    const ws = await getWorkspace("globals.edit");
    const global = findGlobal(ws.config, key);
    if (!global) throw new Error("Unbekannter Bereich.");
    return withSiteLock(ws.site.id, async () => {
      const { saved, files } = await writeGlobal(ws.dir, ws.config, global, values);
      await commit(ws.dir, `${global.label} geändert`, author(ws), [...files, ...await variableFiles(ws, saved)]);
      refresh();
      return saved;
    });
  });
}

export async function saveRedirects(redirects: Redirect[]) {
  return run(async () => {
    const ws = await getWorkspace("settings.redirects");
    return withSiteLock(ws.site.id, async () => {
      const saved = await writeRedirects(ws.dir, ws.config, redirects);
      await commit(ws.dir, "Weiterleitungen geändert", author(ws), [ws.config.redirects!]);
      refresh();
      return saved;
    });
  });
}
