import "server-only";
import { inboxForms } from "./inbox-forms";
import { mayReadSiteFile } from "@/lib/permissions";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, gt, inArray, lt } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { passkeys, approvals, collectionAppearance, deploys, formSettings, formSubmissions, invites, mediaCleanup, memberships, sessions, siteRoles, trash, users } from "@/db/schema";
import type { Role } from "@/db/schema";
import { analyticsSummary, type Period } from "./analytics";
import { currentConnection } from "./connection";
import { cmsOrigin } from "./custom-domains";
import { hashToken } from "./auth";
import { CONFIG_FILE, findCollection } from "./config";
import { getChangeSet, listEntries, listPages, readEntry, readGlobal, readPage, readRedirects } from "./content";
import { git, log, showFile, uncommittedFiles, unpublishedFiles } from "./git";
import { listMedia, mediaValue } from "./media";
import { mediaLocationCounts } from "./media-migrate";
import { publicCmsUrl, siteStorageConfig } from "./storage";
import { listNotifications } from "./notifications";
import { notificationFrom } from "./site-mail";
import { getSiteContext, getWorkspace, requirePermission, type Workspace } from "./sites";
import { listGrants } from "./oauth";

/* All functions here are for Server Components. They check access themselves. */

async function workspaceWithChanges() {
  const ws = await getWorkspace();
  const changes = await getChangeSet(ws.dir, ws.site.branch);
  return { ws, changes };
}

/* ---------- Pages ---------- */

export async function getPages() {
  const { ws, changes } = await workspaceWithChanges();
  return listPages(ws.dir, ws.config, changes);
}

/** A page by file name or by URL path (`/ueber-uns`). Falls back to the start page. */
export async function getPageForEditor(nameOrPath?: string | null) {
  const { ws, changes } = await workspaceWithChanges();
  const pages = await listPages(ws.dir, ws.config, changes);
  const summary =
    pages.find((p) => p.name === nameOrPath) ?? pages.find((p) => p.path === nameOrPath) ?? pages.find((p) => p.path === "/") ?? pages[0];
  if (!summary) return { pages, page: null, name: null };
  return { pages, page: await readPage(ws.dir, ws.config, summary.name), name: summary.name };
}

export async function getPage(name: string) {
  const ws = await getWorkspace();
  try {
    return await readPage(ws.dir, ws.config, name);
  } catch {
    notFound();
  }
}

/* ---------- Collections ---------- */

export async function getCollectionsOverview() {
  const { ws, changes } = await workspaceWithChanges();
  const styles = await db.select().from(collectionAppearance).where(eq(collectionAppearance.siteId, ws.site.id));
  const byKey = new Map(styles.map((style) => [style.collectionKey, style]));
  return Promise.all(
    ws.config.collections.map(async (collection) => {
      const entries = await listEntries(ws.dir, collection, changes);
      return {
        collection,
        appearance: byKey.get(collection.key),
        count: entries.length,
      };
    }),
  );
}

export async function getCollection(key: string) {
  const { ws, changes } = await workspaceWithChanges();
  const collection = findCollection(ws.config, key);
  if (!collection) notFound();
  return { collection, entries: await listEntries(ws.dir, collection, changes) };
}

export async function getEntry(key: string, id: string) {
  const { ws, changes } = await workspaceWithChanges();
  const collection = findCollection(ws.config, key);
  if (!collection) notFound();
  try {
    const values = await readEntry(ws.dir, collection, id);
    return { collection, id, values, status: (await listEntries(ws.dir, collection, changes)).find((e) => e.id === id)?.status ?? "live" };
  } catch {
    notFound();
  }
}

/* ---------- Globals ---------- */

export async function getGlobals() {
  const { ws, changes } = await workspaceWithChanges();
  return Promise.all(
    ws.config.globals.map(async (global) => ({
      global,
      values: await readGlobal(ws.dir, global),
      updatedAt: changes.lastChange.get(global.path)?.date ?? null,
      updatedBy: changes.lastChange.get(global.path)?.author ?? null,
    })),
  );
}

/* ---------- Media ---------- */

export async function getMedia() {
  const { ws, changes } = await workspaceWithChanges();
  return listMedia(ws.site.id, ws.dir, ws.config, changes);
}

/* ---------- History ---------- */

export type HistoryEntry = {
  sha: string;
  author: string;
  date: string;
  message: string;
  files: string[];
  published: boolean;
};

export async function getHistory(opts: { limit?: number; skip?: number; file?: string } = {}) {
  const ws = await getWorkspace();
  if (opts.file && !mayReadSiteFile(ws, opts.file)) notFound();
  const [entries, liveShas, deployRows] = await Promise.all([
    log(ws.dir, { ref: "kern/draft", limit: opts.limit ?? 60, skip: opts.skip, file: opts.file }),
    git(ws.dir, ["rev-list", "--max-count=2000", ws.site.branch]).then((out) => new Set(out.split("\n").filter(Boolean))),
    db.select().from(deploys).where(eq(deploys.siteId, ws.site.id)).orderBy(desc(deploys.createdAt)).limit(30),
  ]);
  const history: HistoryEntry[] = entries.map((e) => ({
    sha: e.sha,
    author: e.author,
    date: e.date,
    message: e.message,
    files: e.files.filter(file => mayReadSiteFile(ws, file)),
    published: liveShas.has(e.sha),
  }));
  return {
    history,
    deploys: deployRows.map((d) => ({
      id: d.id,
      status: d.status,
      message: d.message,
      commit: d.commit,
      steps: d.steps,
      createdAt: d.createdAt.toISOString(),
      finishedAt: d.finishedAt?.toISOString() ?? null,
    })),
  };
}

/** Old and new text of a file in a commit, for the diff view. */
export async function getCommitDiff(sha: string, file: string) {
  const ws = await getWorkspace();
  if (!/^[0-9a-f]{7,40}$/.test(sha) || !mayReadSiteFile(ws, file)) notFound();
  const [before, after] = await Promise.all([showFile(ws.dir, `${sha}^`, file), showFile(ws.dir, sha, file)]);
  return { before: before ?? "", after: after ?? "" };
}

/** What is waiting to go live: unsaved files and committed but unpublished files. */
export async function getPendingChanges() {
  const ws = await getWorkspace();
  const [unsaved, unpublished] = await Promise.all([uncommittedFiles(ws.dir), unpublishedFiles(ws.dir, ws.site.branch)]);
  return { unsaved: unsaved.filter(file => mayReadSiteFile(ws, file)), unpublished: unpublished.filter(item => mayReadSiteFile(ws, item.file)) };
}

/* ---------- Trash ---------- */

export async function getTrash() {
  const ctx = await getSiteContext();
  // Items older than 30 days are removed for good.
  await db.delete(trash).where(and(eq(trash.siteId, ctx.site.id), lt(trash.deletedAt, new Date(Date.now() - 30 * 86_400_000))));
  const rows = await db
    .select({ item: trash, by: users.name })
    .from(trash)
    .leftJoin(users, eq(users.id, trash.deletedBy))
    .where(eq(trash.siteId, ctx.site.id))
    .orderBy(desc(trash.deletedAt));
  return rows.map(({ item, by }) => ({
    id: item.id,
    kind: item.kind,
    label: item.label,
    path: item.path,
    meta: item.meta,
    deletedBy: by,
    deletedAt: item.deletedAt.toISOString(),
    expiresAt: new Date(item.deletedAt.getTime() + 30 * 86_400_000).toISOString(),
  }));
}

/* ---------- Approvals ---------- */

export async function getApprovals() {
  const ctx = await getSiteContext();
  const rows = await db
    .select({ approval: approvals, requester: users.name })
    .from(approvals)
    .leftJoin(users, eq(users.id, approvals.requestedBy))
    .where(eq(approvals.siteId, ctx.site.id))
    .orderBy(desc(approvals.createdAt))
    .limit(100);
  const reviewerIds = rows.map((r) => r.approval.reviewedBy).filter((id): id is string => Boolean(id));
  const reviewers = reviewerIds.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, reviewerIds)) : [];
  return rows.map(({ approval, requester }) => ({
    id: approval.id,
    title: approval.title,
    note: approval.note,
    files: approval.files,
    commit: approval.commit,
    status: approval.status,
    comment: approval.comment,
    requestedBy: requester,
    reviewedBy: reviewers.find((r) => r.id === approval.reviewedBy)?.name ?? null,
    createdAt: approval.createdAt.toISOString(),
    reviewedAt: approval.reviewedAt?.toISOString() ?? null,
  }));
}

/* ---------- Forms ---------- */

/** Notification and reply settings per configured form, with defaults for forms never configured. */
async function formSettingsOf(ws: Workspace) {
  const rows = await db.select().from(formSettings).where(eq(formSettings.siteId, ws.site.id));
  return Object.fromEntries(
    ws.config.forms.map((f) => {
      const row = rows.find((r) => r.form === f.key);
      return [
        f.key,
        {
          notify: row?.notify ?? false,
          recipients: row?.recipients ?? [],
          subject: row?.subject ?? "",
          replySubject: row?.replySubject ?? "",
          replyBody: row?.replyBody ?? "",
        },
      ];
    }),
  );
}

export async function getForms(messageId?: string) {
  const ws = await getWorkspace("forms.read");
  const rows = await db
    .select()
    .from(formSubmissions)
    .where(and(eq(formSubmissions.siteId, ws.site.id), messageId ? eq(formSubmissions.id, messageId) : undefined))
    .orderBy(desc(formSubmissions.createdAt))
    .limit(500);
  return {
    forms: inboxForms(ws.site.id, ws.config.forms),
    canConfigure: ws.permissions.includes("forms.settings"),
    settings: Object.fromEntries(Object.entries(await formSettingsOf(ws)).map(([key, value]) => [key, {
      notify: value.notify && value.recipients.length > 0, subject: value.subject, replyBody: value.replyBody, replySubject: value.replySubject,
    }])),
    submissions: rows.map((r) => ({
      id: r.id,
      form: r.form,
      data: r.data,
      page: r.page,
      read: r.read,
      archived: r.archived,
      spam: r.spam,
      spamReason: r.spamReason,
      mailStatus: r.mailStatus,
      mailError: r.mailError,
      mailedAt: r.mailedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

/* ---------- Team ---------- */

export async function canLeaveSite() {
  const { user, role, site } = await getSiteContext();
  if (user.isAdmin) return false;
  if (role !== "owner") return true;
  const owners = await db.select({ id: memberships.userId }).from(memberships)
    .where(and(eq(memberships.siteId, site.id), eq(memberships.role, "owner"))).limit(2);
  return owners.length > 1;
}

export async function getTeam() {
  const ctx = await requirePermission("team.read");
  const mayInvite = ctx.permissions.includes("team.invite");
  const openInvites = and(eq(invites.siteId, ctx.site.id), gt(invites.expiresAt, new Date()));
  const [members, pending, roles, reserved] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, role: memberships.role, customRoleId: memberships.customRoleId, extras: memberships.extras, since: memberships.createdAt })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.siteId, ctx.site.id)),
    mayInvite ? db.select().from(invites).where(openInvites).orderBy(desc(invites.createdAt)) : [],
    db.select().from(siteRoles).where(eq(siteRoles.siteId, ctx.site.id)).orderBy(siteRoles.name),
    !mayInvite && ctx.permissions.includes("team.roles")
      ? db.selectDistinct({ customRoleId: invites.customRoleId }).from(invites).where(openInvites)
      : [],
  ]);
  const rank: Record<Role, number> = { owner: 0, admin: 1, editor: 2, viewer: 3 };
  return {
    me: ctx.user.id,
    myRole: ctx.role,
    invitedRoleIds: [...new Set([...pending, ...reserved].flatMap(i => i.customRoleId ? [i.customRoleId] : []))],
    roles,
    customRoleId: ctx.customRoleId,
    members: members
      .sort((a, b) => rank[a.role] - rank[b.role] || a.name.localeCompare(b.name, "de"))
      .map((m) => ({ ...m, since: m.since.toISOString() })),
    invites: pending.map((i) => ({ id: i.id, name: i.name, email: i.email, role: i.role, customRoleId: i.customRoleId, expiresAt: i.expiresAt.toISOString() })),
  };
}

/* ---------- Settings ---------- */

export async function getSettings(section: "general" | "forms" | "redirects" | "schema" | "repository" | "media" | "embed" | "assistant") {
  const ws = await getWorkspace();
  const assistant = section === "assistant";
  const [configSource, redirects, formSettings, media, connection] = await Promise.all([
    section === "schema" && ws.permissions.includes("settings.schema") ? readFile(path.join(ws.dir, CONFIG_FILE), "utf8") : "",
    (section === "redirects" || assistant) && ws.permissions.includes("settings.redirects") ? readRedirects(ws.dir, ws.config) : [],
    (section === "forms" || assistant) && ws.permissions.includes("forms.settings") ? formSettingsOf(ws) : null,
    section === "media" && (ws.permissions.includes("storage.settings") || ws.permissions.includes("storage.move")) ? mediaStorageInfo(ws) : null,
    section === "embed" && ws.permissions.includes("settings.embed")
      ? Promise.all([currentConnection(ws.dir, ws.site.branch), cmsOrigin(ws.site.customerId)]).then(([file, url]) => ({ file, expected: { url, site: ws.site.publicKey } }))
      : null,
  ]);
  return {
    site: {
      name: ws.site.name,
      key: ws.site.key,
      repoPath: ws.site.repoPath,
      branch: ws.site.branch,
      liveUrl: ws.site.liveUrl,
      requireApproval: ws.site.requireApproval,
      analyticsEnabled: ws.site.analyticsEnabled,
      analyticsPersonal: ws.site.analyticsPersonal,
      publicKey: ws.site.publicKey,
      allowedOrigins: ws.site.allowedOrigins,
    },
    role: ws.role,
    config: ws.config,
    configSource,
    configFile: CONFIG_FILE,
    redirects,
    formSettings,
    sender: notificationFrom(ws.site.name),
    media,
    connection,
  };
}

async function mediaStorageInfo(ws: Workspace) {
  const [custom, counts, pending] = await Promise.all([
    siteStorageConfig(ws.site.id),
    mediaLocationCounts(ws.site.id, ws.dir, ws.config),
    db.select({ id: mediaCleanup.id }).from(mediaCleanup).where(eq(mediaCleanup.siteId, ws.site.id)),
  ]);
  return {
    storage: ws.site.mediaStorage,
    customAvailable: Boolean(custom),
    custom: custom && ws.permissions.includes("storage.settings") ? { ...custom, secretAccessKey: "" } : null,
    counts,
    cmsAvailable: Boolean(process.env.S3_BUCKET),
    cmsBaseUrl: `${publicCmsUrl()}/files/${ws.site.id}/`,
    publicUrlConfigured: Boolean(process.env.KERN_PUBLIC_URL),
    repoPrefix: mediaValue(ws.config, ""),
    pendingCleanup: pending.length,
  };
}

export type MediaStorageInfo = Awaited<ReturnType<typeof mediaStorageInfo>>;

/* ---------- Profile ---------- */

export async function getProfile() {
  const ctx = await getSiteContext();
  const rows = await db
    .select({ id: sessions.id, userAgent: sessions.userAgent, createdAt: sessions.createdAt })
    .from(sessions)
    .where(and(eq(sessions.userId, ctx.user.id), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.createdAt));
  const { cookies } = await import("next/headers");
  const current = hashToken((await cookies()).get("kern_session")?.value ?? "");
  return {
    user: ctx.user,
    sites: ctx.sites,
    passkeys: (await db.select({ id: passkeys.id, rpId: passkeys.rpId, createdAt: passkeys.createdAt })
      .from(passkeys).where(eq(passkeys.userId, ctx.user.id)).orderBy(desc(passkeys.createdAt)))
      .map(row => ({ ...row, createdAt: row.createdAt.toISOString() })),
    sessions: rows.map((s) => ({ id: s.id.slice(0, 8), userAgent: s.userAgent, createdAt: s.createdAt.toISOString(), current: s.id === current })),
    apps: (await listGrants(ctx.user.id)).map((g) => ({
      id: g.id,
      app: g.app,
      createdAt: g.createdAt.toISOString(),
      lastUsedAt: g.lastUsedAt?.toISOString() ?? null,
    })),
  };
}

/* ---------- Notifications ---------- */

export async function getNotifications() {
  const ctx = await getSiteContext();
  return listNotifications(ctx.site.id, ctx.user.id, ctx.permissions);
}

/* ---------- Dashboard ---------- */

export async function getDashboard(period: Period) {
  const { ws, changes } = await workspaceWithChanges();
  const [pages, analytics, recent, unread, openApprovals, styles] = await Promise.all([
    listPages(ws.dir, ws.config, changes),
    ws.permissions.includes("analytics.read") ? analyticsSummary(ws.site.id, period, ws.site.analyticsPersonal) : null,
    log(ws.dir, { ref: "kern/draft", limit: 8 }),
    ws.permissions.includes("forms.read") ? db
      .select({ id: formSubmissions.id })
      .from(formSubmissions)
      .where(and(eq(formSubmissions.siteId, ws.site.id), eq(formSubmissions.read, false), eq(formSubmissions.archived, false), eq(formSubmissions.spam, false))) : [],
    db.select({ id: approvals.id }).from(approvals).where(and(eq(approvals.siteId, ws.site.id), eq(approvals.status, "open"))),
    db.select().from(collectionAppearance).where(eq(collectionAppearance.siteId, ws.site.id)),
  ]);
  return {
    user: ws.user,
    site: { name: ws.site.name, analyticsEnabled: ws.site.analyticsEnabled },
    permissions: ws.permissions,
    pages,
    pendingChanges: changes.unsaved.size + changes.unpublished.size,
    analytics,
    recent: recent.map((r) => ({ sha: r.sha, author: r.author, date: r.date, message: r.message })),
    unreadForms: ws.permissions.includes("forms.read") ? unread.length : 0,
    openApprovals: openApprovals.length,
    collections: ws.config.collections.map((c) => {
      const style = styles.find((item) => item.collectionKey === c.key);
      return { key: c.key, singular: c.singular, icon: style?.icon ?? c.icon, color: style?.color ?? "Blau" };
    }),
  };
}
