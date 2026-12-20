"use server";

import { can, mayReadSiteFile, mayChangeVersion, mayPublish } from "@/lib/permissions";
import { withTeam } from "../team-access";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { approvals, formSubmissions, media, type MediaLocation, memberships, sites, trash } from "@/db/schema";
import { locateMedia, writeMedia } from "../media";
import { run } from "../action";
import { safeJoin } from "../content";
import { inspectLive, remoteDraftTip, startPublish } from "../deploy";
import { commit, discard, DRAFT_BRANCH, git, uncommittedFiles, unpublishedFiles, withSiteLock, worktreeDir } from "../git";
import { restartDraft } from "../draft-reset";
import { dismiss, markRead, notify } from "../notifications";
import { ensurePreview, getPreview, stopPreview } from "../preview";
import { ForbiddenError, getSiteContext, getWorkspace, requirePermission, SITE_COOKIE, type Workspace } from "../sites";

function author(ws: Workspace) {
  return { id: ws.user.id, name: ws.user.name, email: ws.user.email };
}

function refresh() {
  revalidatePath("/", "layout");
}

/* ---------- Sites ---------- */

export async function switchSite(siteId: string) {
  return run(async () => {
    const ctx = await getSiteContext();
    if (!ctx.sites.some((s) => s.id === siteId)) throw new Error("Auf diese Website hast du keinen Zugriff.");
    (await cookies()).set(SITE_COOKIE, siteId, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 31_536_000 });
    refresh();
    return null;
  });
}

/**
 * Replaces the current site's draft with its live branch (old draft kept as a backup branch).
 * Offered when the draft has no kern.config.yaml but the live branch has one.
 */
export async function resetDraft() {
  return run(async () => {
    const ctx = await requirePermission("draft.reset");
    const backup = await restartDraft(ctx.site);
    refresh();
    return { backup };
  });
}

export async function updateSiteSettings(input: { name: string; liveUrl: string; requireApproval: boolean; analyticsEnabled: boolean; analyticsPersonal: boolean }) {
  return run(async () => {
    const ctx = await getSiteContext();
    const name = input.name.trim();
    const liveUrl = input.liveUrl.trim() || null;
    if (!name || (liveUrl && !/^https?:\/\//.test(liveUrl))) throw new Error("Bitte prüfe Name und Adresse.");
    const patch: Partial<typeof sites.$inferInsert> = {};
    if (name !== ctx.site.name || liveUrl !== ctx.site.liveUrl) {
      if (!can(ctx, "settings.general")) throw new ForbiddenError();
      Object.assign(patch, { name, liveUrl });
    }
    if (input.requireApproval !== ctx.site.requireApproval) {
      if (!can(ctx, "settings.approval") || typeof input.requireApproval !== "boolean") throw new ForbiddenError();
      patch.requireApproval = input.requireApproval;
    }
    if (input.analyticsEnabled !== ctx.site.analyticsEnabled || input.analyticsPersonal !== ctx.site.analyticsPersonal) {
      if (!can(ctx, "settings.analytics") || typeof input.analyticsEnabled !== "boolean" || typeof input.analyticsPersonal !== "boolean") throw new ForbiddenError();
      Object.assign(patch, { analyticsEnabled: input.analyticsEnabled, analyticsPersonal: input.analyticsPersonal });
    }
    if (!Object.keys(patch).length) return null;
    await db.update(sites).set(patch).where(eq(sites.id, ctx.site.id));
    refresh();
    return null;
  });
}

export async function disconnectSite(confirmName: string) {
  const result = await run(async () => {
    const ctx = await getSiteContext();
    // Customers can't remove their own site, not even as owners; that is up to the agency.
    if (!ctx.user.isAdmin) throw new ForbiddenError("Nur Plattform-Admins können eine Website trennen.");
    if (confirmName.trim() !== ctx.site.name) throw new Error("Der Name stimmt nicht überein.");
    stopPreview(ctx.site.id);
    const dir = worktreeDir(ctx.site);
    if (existsSync(dir)) await git(ctx.site.repoPath, ["worktree", "remove", "--force", dir]).catch(() => rm(dir, { recursive: true, force: true }));
    await db.delete(sites).where(eq(sites.id, ctx.site.id));
    (await cookies()).delete(SITE_COOKIE);
    return null;
  });
  if (result.ok) redirect("/sites");
  return result;
}

export async function leaveSite(expectedSite: string) {
  const result = await run(async () => {
    await withTeam("leave", async ({ target, tx, user, memberWhere }) => {
      target(user.id);
      await tx.delete(memberships).where(memberWhere(user.id));
    }, expectedSite);
    (await cookies()).delete(SITE_COOKIE);
    return null;
  });
  if (result.ok) redirect("/");
  return result;
}

/* ---------- Preview ---------- */

async function cmsUrl() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? "http";
  return process.env.KERN_PUBLIC_URL ?? `${proto}://${host}`;
}

export async function startPreview() {
  return run(async () => {
    const ws = await getWorkspace();
    void ensurePreview(ws.site, ws.dir, ws.config, await cmsUrl());
    return getPreview(ws.site.id);
  });
}

export async function restartPreview() {
  return run(async () => {
    const ws = await getWorkspace("preview.restart");
    stopPreview(ws.site.id);
    void ensurePreview(ws.site, ws.dir, ws.config, await cmsUrl());
    return getPreview(ws.site.id);
  });
}

/* ---------- Publishing ---------- */

export async function checkPublication() {
  return run(async () => {
    const ws = await getWorkspace();
    if (!mayPublish(ws, ws.site.requireApproval) && !can(ws, "approval.review")) throw new ForbiddenError();
    const { revision, changes } = await withSiteLock(ws.site.id, () => inspectLive(ws.site, ws.dir), { backup: false });
    const visible = changes.filter(c => mayReadSiteFile(ws, c.file) && (!c.original || mayReadSiteFile(ws, c.original)));
    return { revision, changes: visible, hidden: changes.length - visible.length };
  });
}

export async function incomingDiff(live: string, file: string) {
  return run(async () => {
    const ws = await getWorkspace();
    if (!mayPublish(ws, ws.site.requireApproval) && !can(ws, "approval.review")) throw new ForbiddenError();
    if (!mayReadSiteFile(ws, file) || !/^[a-f0-9]{40}$/.test(live) || (live !== (await git(ws.dir, ["rev-parse", ws.site.branch])).trim() && live !== await remoteDraftTip(ws.site, ws.dir))) {
      throw new Error("Bitte prüfen Sie den Live-Stand erneut.");
    }
    const base = (await git(ws.dir, ["merge-base", DRAFT_BRANCH, live])).trim();
    const flags = ["--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--relative"];
    const refs = [base, live, "--", file];
    const names = await git(ws.dir, [...flags, "--name-only", "-z", ...refs]);
    if (names !== file + "\0") throw new ForbiddenError();
    const patch = await git(ws.dir, [...flags, "-U2", ...refs]);
    return patch.length > 24000 ? patch.slice(0, 24000) + "\n… Vorschau gekürzt" : patch;
  });
}

export async function publish(message?: string, reviewedLive?: string, retryId?: string) {
  return run(async () => {
    const ws = await getWorkspace("publish");
    if (!mayPublish(ws, ws.site.requireApproval)) {
      throw new Error("Auf dieser Website müssen Änderungen erst freigegeben werden.");
    }
    const deployId = await startPublish(ws.site, ws.dir, ws.config, author(ws), message?.trim() || "Änderungen veröffentlicht", reviewedLive, retryId);
    refresh();
    return { deployId };
  });
}

/** Throws away every unpublished change and resets the draft to the live site. */
export async function discardAllChanges() {
  return run(async () => {
    const ws = await getWorkspace("draft.clear");
    return withSiteLock(ws.site.id, async () => {
      await git(ws.dir, ["reset", "-q", "--hard", ws.site.branch]);
      await git(ws.dir, ["clean", "-fdq", "-e", "node_modules"]);
      refresh();
      return null;
    });
  });
}

export async function requestApproval(input: { title: string; note: string }) {
  return run(async () => {
    const ws = await getWorkspace("approval.request");
    return withSiteLock(ws.site.id, async () => {
      await commit(ws.dir, "Zur Freigabe gespeichert", author(ws));
      const files = (await unpublishedFiles(ws.dir, ws.site.branch)).map((f) => f.file);
      if (files.length === 0) throw new Error("Es gibt keine Änderungen zum Freigeben.");
      const sha = (await git(ws.dir, ["rev-parse", DRAFT_BRANCH])).trim();
      const [created] = await db
        .insert(approvals)
        .values({
          siteId: ws.site.id,
          requestedBy: ws.user.id,
          title: input.title.trim() || "Änderungen",
          note: input.note.trim(),
          files,
          commit: sha,
        })
        .returning({ id: approvals.id });
      await notify(ws.site.id, null, "approval", `${ws.user.name} bittet um Freigabe: ${input.title.trim() || "Änderungen"}`, `/approvals?open=${created.id}`);
      refresh();
      return null;
    });
  });
}

export async function reviewApproval(id: string, decision: "approved" | "rejected", comment?: string, reviewedLive?: string) {
  return run(async () => {
    const ws = await getWorkspace("approval.review");
    if (decision !== "approved" && decision !== "rejected") throw new Error("Ungültige Entscheidung.");
    const [approval] = await db.select().from(approvals).where(and(eq(approvals.id, id), eq(approvals.siteId, ws.site.id)));
    if (!approval || approval.status !== "open") throw new Error("Diese Anfrage ist schon erledigt.");
    let deployId: string | null = null;
    if (decision === "approved") {
      deployId = await startPublish(ws.site, ws.dir, ws.config, author(ws), approval.title, reviewedLive);
    }
    await db
      .update(approvals)
      .set({ status: decision, reviewedBy: ws.user.id, reviewedAt: new Date(), comment: comment?.trim() || null })
      .where(eq(approvals.id, id));
    if (approval.requestedBy) {
      await notify(
        ws.site.id,
        approval.requestedBy,
        "approval",
        decision === "approved" ? `„${approval.title}“ wurde freigegeben` : `„${approval.title}“ wurde abgelehnt`,
        `/approvals?open=${approval.id}`,
      );
    }
    refresh();
    return { deployId };
  });
}

/* ---------- History ---------- */

export async function restoreVersion(file: string, sha: string) {
  return run(async () => {
    const ws = await getWorkspace("history.restore");
    if (!/^[0-9a-f]{7,40}$/.test(sha)) throw new Error("Ungültige Version.");
    if (!mayChangeVersion(ws, file, "history.restore")) throw new ForbiddenError();
    return withSiteLock(ws.site.id, async () => {
      const entry = await git(ws.dir, ["--literal-pathspecs", "ls-tree", "-z", sha, "--", file]);
      if (!/^100(644|755) blob /.test(entry)) throw new Error("Keine reguläre Datei in dieser Version.");
      await git(ws.dir, ["--literal-pathspecs", "checkout", sha, "--", file]);
      const committed = await commit(ws.dir, `Version vom ${sha.slice(0, 7)} wiederhergestellt`, author(ws), [file]);
      refresh();
      return { sha: committed };
    });
  });
}

/** Undoes all edits since the last save for the given files (or everything). */
export async function discardUnsaved(files?: string[]) {
  return run(async () => {
    const ws = await getWorkspace("draft.discard");
    return withSiteLock(ws.site.id, async () => {
      const unsaved = new Set(await uncommittedFiles(ws.dir));
      const targets = files ?? [...unsaved];
      if (!Array.isArray(targets) || targets.some(file => !unsaved.has(file) || !mayChangeVersion(ws, file, "draft.discard"))) {
        throw new ForbiddenError("Diese Änderungen können nicht verworfen werden.");
      }
      await discard(ws.dir, targets);
      refresh();
      return null;
    });
  });
}

/* ---------- Trash ---------- */

export async function restoreFromTrash(id: string) {
  return run(async () => {
    const ws = await getWorkspace("trash.restore");
    const [item] = await db.select().from(trash).where(and(eq(trash.id, id), eq(trash.siteId, ws.site.id)));
    if (!item) throw new Error("Nicht mehr im Papierkorb.");
    return withSiteLock(ws.site.id, async () => {
      const location = (item.meta.location ?? "repo") as MediaLocation;
      if (item.kind === "media" && location !== "repo") {
        // Back into the storage it came from (or the repository if that storage is gone).
        const name = path.basename(item.path);
        if (await locateMedia(ws.site.id, ws.dir, ws.config, name)) throw new Error(`„${name}“ gibt es schon.`);
        let restoredTo: MediaLocation = location;
        try {
          await writeMedia(ws.site.id, ws.dir, ws.config, location, name, Buffer.from(item.content, "base64"));
        } catch {
          restoredTo = "repo";
          await writeMedia(ws.site.id, ws.dir, ws.config, "repo", name, Buffer.from(item.content, "base64"));
        }
        await db
          .update(media)
          .set({ alt: item.meta.alt ?? "", caption: item.meta.caption ?? "" })
          .where(and(eq(media.siteId, ws.site.id), eq(media.name, name)));
        if (restoredTo === "repo") await commit(ws.dir, `„${item.label}“ wiederhergestellt`, author(ws), [item.path]);
        await db.delete(trash).where(eq(trash.id, id));
        refresh();
        return null;
      }
      const target = safeJoin(ws.dir, item.path);
      if (existsSync(target)) throw new Error(`Unter ${item.path} liegt schon eine Datei.`);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, item.binary ? Buffer.from(item.content, "base64") : item.content);
      if (item.kind === "media") {
        await db
          .insert(media)
          .values({ siteId: ws.site.id, name: path.basename(item.path), alt: item.meta.alt ?? "", caption: item.meta.caption ?? "" })
          .onConflictDoNothing();
      }
      await commit(ws.dir, `„${item.label}“ wiederhergestellt`, author(ws), [item.path]);
      await db.delete(trash).where(eq(trash.id, id));
      refresh();
      return null;
    });
  });
}

export async function deleteFromTrash(ids: string[]) {
  return run(async () => {
    const ws = await getWorkspace("trash.delete");
    if (ids.length) await db.delete(trash).where(and(eq(trash.siteId, ws.site.id), inArray(trash.id, ids)));
    refresh();
    return null;
  });
}

export async function emptyTrash() {
  return run(async () => {
    const ws = await getWorkspace("trash.delete");
    await db.delete(trash).where(eq(trash.siteId, ws.site.id));
    refresh();
    return null;
  });
}


/* ---------- Form submissions ---------- */

export async function updateSubmissions(ids: string[], change: { read?: boolean; archived?: boolean; spam?: boolean }) {
  return run(async () => {
    const ctx = await requirePermission("forms.update");
    if (ids.length) {
      await db
        .update(formSubmissions)
        .set({
          ...(typeof change.read === "boolean" && { read: change.read }),
          ...(typeof change.archived === "boolean" && { archived: change.archived }),
          ...(typeof change.spam === "boolean" && { spam: change.spam }),
          ...(change.spam === false && { spamReason: null }),
        })
        .where(and(eq(formSubmissions.siteId, ctx.site.id), inArray(formSubmissions.id, ids)));
    }
    refresh();
    return null;
  });
}

export async function deleteSubmissions(ids: string[]) {
  return run(async () => {
    const ctx = await requirePermission("forms.delete");
    if (ids.length) await db.delete(formSubmissions).where(and(eq(formSubmissions.siteId, ctx.site.id), inArray(formSubmissions.id, ids)));
    refresh();
    return null;
  });
}

/* ---------- Notifications ---------- */

/** Without id: all of this user's notifications. */
export async function markNotificationsRead(id?: string) {
  return run(async () => {
    const ctx = await getSiteContext();
    await markRead(ctx.site.id, ctx.user.id, ctx.permissions, id);
    return null;
  });
}

/** Without id: clears the whole list for this user. */
export async function deleteNotifications(id?: string) {
  return run(async () => {
    const ctx = await getSiteContext();
    await dismiss(ctx.site.id, ctx.user.id, ctx.permissions, id);
    return null;
  });
}
