import "server-only";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { canOpenPlugin } from "@/lib/plugin-access";
import type { PluginScope } from "@/lib/plugins";
import type { BlockData, PageData } from "@/lib/kern-types";
import { getWorkspace, ForbiddenError } from "./sites";
import { approvedPluginScopes, addPluginRecord, pluginRecords, removePluginRecord } from "./plugins";
import { readPage } from "./content";
import { getPages, getCollection, getEntry, getGlobals, getTeam, getForms, getMedia } from "./queries";
import { createPage, savePage, saveGlobal, saveEntry, updatePageSettings } from "./actions/content";

/** Server-only. A reviewed plugin binds its own literal ID, never a request parameter. */
export async function pluginApi(id: string) {
  const ws = await getWorkspace();
  const { site, config, dir } = ws;
  if (!canOpenPlugin(ws, id)) throw new ForbiddenError();
  const scopes = new Set(approvedPluginScopes(site.id, id));
  function grant(scope: PluginScope) {
    if (!scopes.has(scope)) throw new ForbiddenError();
  }
  function scoped<A extends unknown[], R>(scope: PluginScope, fn: (...args: A) => R) {
    return (...args: A) => {
      grant(scope);
      return fn(...args);
    };
  }
  return {
    website: scoped("site", () => ({
      id: site.id, name: site.name, key: site.key, url: site.liveUrl, branch: site.branch,
      requireApproval: site.requireApproval, customerId: site.customerId,
      blocks: config.blocks, collections: config.collections, globals: config.globals, marks: config.marks,
    })),
    customer: scoped("customer", async () => {
      if (!site.customerId) return null;
      const [customer] = await db.select().from(customers).where(eq(customers.id, site.customerId));
      if (!customer) return null;
      const { id, name, domain, status, createdAt, contactName, contactEmail, phone, notes, aquisaId } = customer;
      return { id, name, domain, status, createdAt, ...(ws.user.isAdmin ? { contactName, contactEmail, phone, notes, aquisaId } : {}) };
    }),
    pages: {
      list: scoped("pages", getPages),
      read: scoped("pages", (name: string) => readPage(dir, config, name)),
      create: scoped("pages", createPage),
      save: scoped("pages", savePage),
      settings: scoped("pages", updatePageSettings),
    },
    blocks: {
      definitions: scoped("pages", () => config.blocks),
      create: scoped("pages", (type: string, values: Record<string, unknown> = {}): BlockData => {
        const def = config.blocks.find(block => block.type === type);
        if (!def) throw new Error("Unbekannter Seitenbereich.");
        const defaults = Object.fromEntries(def.fields.filter(f => f.default !== undefined).map(f => [f.name, structuredClone(f.default)]));
        return { ...defaults, ...values, type, id: "b-" + randomUUID() };
      }),
      append: scoped("pages", (name: string, page: PageData, block: BlockData) =>
        savePage(name, { ...page, blocks: [...page.blocks, block] })),
    },
    globals: { list: scoped("globals", getGlobals), save: scoped("globals", saveGlobal) },
    collections: {
      list: scoped("entries", () => config.collections),
      entries: scoped("entries", getCollection),
      read: scoped("entries", getEntry),
      save: scoped("entries", saveEntry),
    },
    media: scoped("media", getMedia),
    team: scoped("team", async () => {
      const { members, roles } = await getTeam();
      return { members, roles };
    }),
    forms: scoped("forms", async () => {
      const { forms, submissions } = await getForms();
      return { forms, submissions };
    }),
    storage: {
      list: scoped("storage", () => pluginRecords(site.id, id)),
      add: scoped("storage", (data: Record<string, string>) => addPluginRecord(site.id, id, data)),
      remove: scoped("storage", (key: string) => removePluginRecord(site.id, id, key)),
    },
  };
}
