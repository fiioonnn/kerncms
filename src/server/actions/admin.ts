"use server";

import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { and, eq, gt, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { customers, githubApp, invites, memberships, sessions, sites, users, type Role } from "@/db/schema";
import { deleteAccountWithMemberships, protectOwner } from "../team-access";
import { standardRoles } from "@/lib/permissions";
import { roleLabels } from "@/lib/kern-types";
import { run } from "../action";
import { hashToken, newToken, requireAdmin } from "../auth";
import { CONFIG_FILE, parseConfig, summarizeConfig } from "../config";
import { encrypt } from "../crypto";
import { cleanCustomer, validEmail, type CustomerInput } from "../customers";
import { restartDraft } from "../draft-reset";
import { DRAFT_BRANCH, git, showFile, worktreeDir } from "../git";
import { fetchRemote, findRemoteSites, listBranches, listRepos, readRemoteConfig, verifyGithubApp } from "../github";
import { sendDomainInstructions, sendInvite, type DnsRecordMail } from "../mail";
import { stopPreview } from "../preview";
import { cloudflareConfigured, cmsOrigin, cnameTarget, domainReachable, hostnameInfo, normalizeDomain, registerHostname, removeHostname } from "../custom-domains";
import { connectGithubSite, connectSite, inspectRepo } from "../sites";

function refresh() {
  revalidatePath("/", "layout");
}

/* ---------- Customers ---------- */

export type { CustomerInput } from "../customers";

export async function createCustomer(input: CustomerInput) {
  return run(async () => {
    await requireAdmin();
    const data = cleanCustomer(input);
    if (data.aquisaId) {
      const [taken] = await db.select({ name: customers.name }).from(customers).where(eq(customers.aquisaId, data.aquisaId));
      if (taken) throw new Error(`Dieser Kunde aus Aquisa ist schon als „${taken.name}“ in kerncms angelegt.`);
    }
    const [row] = await db.insert(customers).values(data).returning({ id: customers.id });
    refresh();
    return { id: row.id };
  });
}

export async function updateCustomer(id: string, input: CustomerInput) {
  return run(async () => {
    await requireAdmin();
    // Editing a customer never changes which Aquisa customer it came from.
    const data = cleanCustomer(input);
    delete data.aquisaId;
    await db.update(customers).set(data).where(eq(customers.id, id));
    refresh();
    return null;
  });
}

/** Deletes the customer record; its sites stay and become unassigned. */
export async function deleteCustomer(id: string) {
  return run(async () => {
    await requireAdmin();
    const [row] = await db.select({ hostnameId: customers.domainHostnameId }).from(customers).where(eq(customers.id, id));
    if (row?.hostnameId) await removeHostname(row.hostnameId);
    await db.delete(customers).where(eq(customers.id, id));
    refresh();
    return null;
  });
}

/* ---------- Customer domain ---------- */

/** Sets the customer's own CMS address and registers it with Cloudflare for SaaS when that is set up. */
export async function setCustomerDomain(id: string, input: string) {
  return run(async () => {
    await requireAdmin();
    const domain = normalizeDomain(input);
    if (!domain) throw new Error("Bitte gib eine Domain ein.");
    const [current] = await db.select().from(customers).where(eq(customers.id, id));
    if (!current) throw new Error("Unbekannter Kunde.");
    const [taken] = await db.select({ name: customers.name }).from(customers).where(and(eq(customers.domain, domain), ne(customers.id, id)));
    if (taken) throw new Error(`${domain} gehört schon zu ${taken.name}.`);
    if (current.domainHostnameId && current.domain !== domain) await removeHostname(current.domainHostnameId);
    let hostnameId: string | null = null;
    let status: "pending" | "active" | "error" = "active";
    if (cloudflareConfigured()) {
      const registered = await registerHostname(domain);
      hostnameId = registered.id;
      status = (await domainReachable(domain)) ? "active" : registered.info.status;
    }
    await db.update(customers).set({ domain, domainHostnameId: hostnameId, domainStatus: status }).where(eq(customers.id, id));
    refresh();
    return null;
  });
}

/** Asks Cloudflare whether DNS and certificate are ready and stores the result. A domain that already answers counts as active. */
export async function checkCustomerDomain(id: string) {
  return run(async () => {
    await requireAdmin();
    const [row] = await db.select().from(customers).where(eq(customers.id, id));
    if (!row?.domain) throw new Error("Der Kunde hat keine eigene Domain.");
    if (!row.domainHostnameId) return { status: row.domainStatus ?? "active" };
    const [info, reachable] = await Promise.all([hostnameInfo(row.domainHostnameId), domainReachable(row.domain)]);
    const status = reachable ? "active" : info.status;
    await db.update(customers).set({ domainStatus: status }).where(eq(customers.id, id));
    refresh();
    return { status };
  });
}

/** Mails the customer the DNS records their own CMS address needs. */
export async function mailDomainInstructions(id: string, input: { email: string }) {
  return run(async () => {
    await requireAdmin();
    const email = input.email.trim().toLowerCase();
    if (!validEmail(email)) throw new Error("Bitte gib eine gültige E-Mail-Adresse ein.");
    const [row] = await db.select().from(customers).where(eq(customers.id, id));
    if (!row?.domain) throw new Error("Der Kunde hat keine eigene Domain.");
    const target = cnameTarget();
    if (!target) throw new Error("KERN_CUSTOM_DOMAIN_TARGET ist nicht gesetzt, es gibt kein Ziel für den CNAME.");
    const records: DnsRecordMail[] = [{ type: "CNAME", name: row.domain, value: target, note: "Bei Cloudflare: Nur DNS (graue Wolke)" }];
    if (row.domainHostnameId) {
      const info = await hostnameInfo(row.domainHostnameId).catch(() => null);
      for (const r of info?.txtRecords ?? []) records.push({ type: "TXT", name: r.name, value: r.value, note: "Nur nötig, falls der CNAME allein nicht reicht." });
    }
    const greeting = row.contactName && email === row.contactEmail?.toLowerCase() ? `Hallo ${row.contactName},` : "Hallo,";
    try {
      await sendDomainInstructions(email, { greeting, domain: row.domain, records });
    } catch (error) {
      console.error("[kern] Mailversand fehlgeschlagen:", error);
      throw new Error("Die E-Mail konnte nicht verschickt werden.");
    }
    return null;
  });
}

export async function removeCustomerDomain(id: string) {
  return run(async () => {
    await requireAdmin();
    const [row] = await db.select().from(customers).where(eq(customers.id, id));
    if (row?.domainHostnameId) await removeHostname(row.domainHostnameId);
    await db.update(customers).set({ domain: null, domainHostnameId: null, domainStatus: null }).where(eq(customers.id, id));
    refresh();
    return null;
  });
}

export async function assignSiteCustomer(siteId: string, customerId: string | null) {
  return run(async () => {
    await requireAdmin();
    await db.update(sites).set({ customerId }).where(eq(sites.id, siteId));
    refresh();
    return null;
  });
}

/* ---------- Connecting sites ---------- */

export async function githubRepos(installationId: string) {
  return run(async () => {
    await requireAdmin();
    const [repos, connected] = await Promise.all([listRepos(installationId), db.select({ repo: sites.githubRepo, rootDir: sites.rootDir }).from(sites)]);
    // A repository connected as a whole is done; one with connected folders may hold more websites.
    const whole = new Set(connected.filter((c) => !c.rootDir).map((c) => c.repo));
    const folders = new Map<string, number>();
    for (const c of connected) if (c.rootDir && c.repo) folders.set(c.repo, (folders.get(c.repo) ?? 0) + 1);
    return repos.map((r) => ({ ...r, connected: whole.has(r.fullName), connectedFolders: folders.get(r.fullName) ?? 0 }));
  });
}

export async function githubBranches(installationId: string, repo: string) {
  return run(async () => {
    await requireAdmin();
    return listBranches(installationId, repo);
  });
}

/**
 * Finds the websites in a repository before connecting: kern.config.yaml in the root and in top-level
 * folders (monorepo), each with a summary so the admin sees what the CMS will offer.
 */
export async function inspectGithubRepo(installationId: string, repo: string, branch: string) {
  return run(async () => {
    await requireAdmin();
    const [found, connected] = await Promise.all([
      findRemoteSites(installationId, repo, branch),
      db.select({ rootDir: sites.rootDir, name: sites.name }).from(sites).where(and(eq(sites.githubRepo, repo), eq(sites.source, "github"))),
    ]);
    return found.map(({ rootDir, source }) => {
      const taken = connected.find((c) => c.rootDir === rootDir);
      try {
        return { rootDir, summary: summarizeConfig(parseConfig(source)), error: null, connectedAs: taken?.name ?? null };
      } catch (error) {
        return { rootDir, summary: null, error: (error as Error).message, connectedAs: taken?.name ?? null };
      }
    });
  });
}

export async function inspectLocalRepo(folder: string) {
  return run(async () => {
    await requireAdmin();
    const { repoPath, branch, config } = await inspectRepo(folder);
    return { ...summarizeConfig(config), repoPath, branch };
  });
}

export async function connectGithubRepository(input: { installationId: string; repo: string; branch: string; rootDir?: string; customerId?: string | null }) {
  return run(async () => {
    await requireAdmin();
    const site = await connectGithubSite(input);
    refresh();
    return { id: site.id, name: site.name };
  });
}

export async function connectLocalRepository(input: { folder: string; customerId?: string | null }) {
  return run(async () => {
    const admin = await requireAdmin();
    const site = await connectSite(admin.id, input.folder, input.customerId);
    refresh();
    return { id: site.id, name: site.name };
  });
}

export async function syncSiteNow(siteId: string) {
  return run(async () => {
    await requireAdmin();
    const [site] = await db.select().from(sites).where(eq(sites.id, siteId));
    if (!site) throw new Error("Unbekannte Website.");
    if (site.source !== "github") throw new Error("Nur GitHub-Websites werden abgeglichen.");
    await fetchRemote(site);
    refresh();
    return null;
  });
}

/** Branches the site's live branch can be switched to (the CMS's own kern/* branches left out). */
export async function siteBranches(siteId: string) {
  return run(async () => {
    await requireAdmin();
    const [site] = await db.select().from(sites).where(eq(sites.id, siteId));
    if (!site) throw new Error("Unbekannte Website.");
    if (site.source === "github" && site.githubInstallationId && site.githubRepo) return listBranches(site.githubInstallationId, site.githubRepo);
    const out = await git(site.repoPath, ["for-each-ref", "--format=%(refname:short)", "refs/heads"]);
    return out.split("\n").map((b) => b.trim()).filter((b) => b && !b.startsWith("kern/"));
  });
}

export type SiteAdminInput = { name: string; liveUrl: string; branch: string; requireApproval: boolean };

/** Admin settings of a site. A new live branch must have kern.config.yaml. */
export async function updateSiteAdmin(siteId: string, input: SiteAdminInput) {
  return run(async () => {
    await requireAdmin();
    const [site] = await db.select().from(sites).where(eq(sites.id, siteId));
    if (!site) throw new Error("Unbekannte Website.");
    const name = input.name.trim();
    const liveUrl = input.liveUrl.trim().replace(/\/+$/, "");
    const branch = input.branch.trim();
    if (!name) throw new Error("Die Website braucht einen Namen.");
    if (liveUrl && !/^https?:\/\/[^\s]+$/.test(liveUrl)) throw new Error("Die Live-Adresse muss mit http:// oder https:// beginnen.");
    if (!branch || branch === DRAFT_BRANCH || branch.startsWith("kern/")) throw new Error("Bitte wähle einen Branch.");
    const branchChanged = branch !== site.branch;
    if (branchChanged) {
      if (site.source === "github") {
        if (!site.githubInstallationId || !site.githubRepo) throw new Error("GitHub-Repository fehlt.");
        parseConfig(await readRemoteConfig(site.githubInstallationId, site.githubRepo, branch, site.rootDir));
      } else {
        const source = await showFile(site.repoPath, branch, site.rootDir ? `${site.rootDir}/${CONFIG_FILE}` : CONFIG_FILE);
        if (source === null) throw new Error(`Auf dem Branch ${branch} fehlt ${CONFIG_FILE}.`);
        parseConfig(source);
      }
    }
    const [updated] = await db
      .update(sites)
      .set({ name, liveUrl: liveUrl || null, branch, requireApproval: input.requireApproval })
      .where(eq(sites.id, site.id))
      .returning();
    if (branchChanged) {
      stopPreview(site.id);
      if (updated.source === "github") await fetchRemote(updated);
    }
    refresh();
    return null;
  });
}

/** Starts a site's draft again from its live branch (old draft kept as kern/draft-backup-…). */
export async function restartSiteDraft(siteId: string) {
  return run(async () => {
    await requireAdmin();
    const [site] = await db.select().from(sites).where(eq(sites.id, siteId));
    if (!site) throw new Error("Unbekannte Website.");
    stopPreview(site.id);
    const backup = await restartDraft(site);
    refresh();
    return { backup };
  });
}

/** Removes a site from kerncms. The repository on GitHub or on disk is not touched, only the CMS's copy. */
export async function removeSite(siteId: string, confirmName: string) {
  return run(async () => {
    await requireAdmin();
    const [site] = await db.select().from(sites).where(eq(sites.id, siteId));
    if (!site) throw new Error("Unbekannte Website.");
    if (confirmName.trim() !== site.name) throw new Error("Der Name stimmt nicht überein.");
    stopPreview(site.id);
    const dir = worktreeDir(site);
    if (site.source === "github") {
      await rm(path.dirname(dir), { recursive: true, force: true });
    } else if (existsSync(dir)) {
      await git(site.repoPath, ["worktree", "remove", "--force", dir]).catch(() => rm(dir, { recursive: true, force: true }));
    }
    await db.delete(sites).where(eq(sites.id, site.id));
    refresh();
    return null;
  });
}

/* ---------- People ---------- */

/** Invites someone to a site, e.g. the customer's contact as owner. Sends the link by mail and returns it. */
export async function inviteToSite(input: { siteId: string; name: string; email: string; role: Role }) {
  return run(async () => {
    const admin = await requireAdmin();
    const name = input.name?.trim();
    if (!name || name.length > 120) throw new Error("Bitte gib einen Namen mit bis zu 120 Zeichen ein.");
    const email = input.email.trim().toLowerCase();
    if (!validEmail(email)) throw new Error("Bitte gib eine gültige E-Mail-Adresse ein.");
    const [site] = await db.select().from(sites).where(eq(sites.id, input.siteId));
    if (!site) throw new Error("Unbekannte Website.");
    const [member] = await db
      .select()
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.siteId, site.id), eq(users.email, email)));
    if (member) throw new Error(`${email} hat schon Zugriff auf ${site.name}.`);
    await db.delete(invites).where(and(eq(invites.siteId, site.id), eq(invites.email, email)));
    const token = newToken();
    await db.insert(invites).values({
      id: hashToken(token),
      siteId: site.id,
      name,
      email,
      role: input.role,
      invitedBy: admin.id,
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    });
    const link = `${await cmsOrigin(site.customerId)}/invite/${token}`;
    let mailed = true;
    try {
      await sendInvite(email, site.name, admin.name, roleLabels[input.role], link);
    } catch {
      mailed = false;
    }
    refresh();
    return { link, mailed };
  });
}

export async function setPluginAccess(userId: string, enabled: boolean) {
  return run(async () => {
    const admin = await requireAdmin();
    if (!admin.isSuperAdmin || userId === admin.id || typeof enabled !== "boolean") {
      throw new Error("Nur der Superadmin kann den Plugin-Zugriff vergeben.");
    }
    const [target] = await db.update(users).set({ pluginAccess: enabled }).where(eq(users.id, userId)).returning({ id: users.id });
    if (!target) throw new Error("Konto nicht gefunden.");
    refresh();
    return null;
  });
}

export async function setUserAdmin(userId: string, isAdmin: boolean) {
  return run(async () => {
    const admin = await requireAdmin();
    if (userId === admin.id && !isAdmin) throw new Error("Du kannst dir die Admin-Rechte nicht selbst entziehen.");
    await db.update(users).set({ isAdmin }).where(eq(users.id, userId));
    refresh();
    return null;
  });
}

/** Blocks or unblocks sign-in; blocking also ends all sessions. */
export async function setUserDisabled(userId: string, disabled: boolean) {
  return run(async () => {
    const admin = await requireAdmin();
    if (userId === admin.id) throw new Error("Du kannst dich nicht selbst sperren.");
    await db.update(users).set({ disabled }).where(eq(users.id, userId));
    if (disabled) await db.delete(sessions).where(eq(sessions.userId, userId));
    refresh();
    return null;
  });
}

export async function setMembershipRole(siteId: string, userId: string, role: Role | null) {
  return run(async () => {
    await requireAdmin();
    if (role !== null && !standardRoles.includes(role)) throw new Error("Unbekannte Rolle.");
    await db.transaction(async tx => {
      await tx.select({ id: sites.id }).from(sites).where(eq(sites.id, siteId)).for("update");
      if (role !== "owner") await protectOwner(tx, siteId, userId);
      if (role === null) await tx.delete(memberships).where(and(eq(memberships.siteId, siteId), eq(memberships.userId, userId)));
      else {
        await tx.insert(memberships)
          .values({ siteId, userId, role })
          .onConflictDoUpdate({ target: [memberships.siteId, memberships.userId], set: { role, customRoleId: null } });
      }
    });
    refresh();
    return null;
  });
}

export async function deleteUser(userId: string) {
  return run(async () => {
    const admin = await requireAdmin();
    if (userId === admin.id) throw new Error("Du kannst dein eigenes Konto hier nicht löschen.");
    const [other] = await db.select({ id: users.id }).from(users).where(and(eq(users.isAdmin, true), ne(users.id, userId))).limit(1);
    if (!other) throw new Error("Es muss mindestens ein Admin übrig bleiben.");
    await deleteAccountWithMemberships(userId);
    refresh();
    return null;
  });
}

/* ---------- GitHub App ---------- */

export async function connectExistingGithubApp(form: FormData) {
  return run(async () => {
    await requireAdmin();
    const appId = String(form.get("appId") ?? "").trim();
    const file = form.get("privateKey");
    const webhookSecret = String(form.get("webhookSecret") ?? "");
    if (!/^[1-9]\d{0,15}$/.test(appId)) throw new Error("Gib die numerische App-ID von GitHub ein.");
    if (!file || typeof file === "string" || !file.size || file.size > 32_768) {
      throw new Error("Wähle die private PEM-Datei der App aus (maximal 32 KB).");
    }
    const privateKey = (await file.text()).trim();
    if (!/^-----BEGIN (RSA )?PRIVATE KEY-----/.test(privateKey)) throw new Error("Die Datei enthält keinen privaten PEM-Schlüssel.");
    const app = await verifyGithubApp(appId, privateKey);
    const [current] = await db.select({ appId: githubApp.appId }).from(githubApp).where(eq(githubApp.id, "default"));
    if (appId !== (current?.appId ?? process.env.GITHUB_APP_ID)) {
      const [inUse] = await db.select({ id: sites.id }).from(sites).where(eq(sites.source, "github")).limit(1);
      if (inUse) throw new Error("Es sind noch Websites mit einer anderen GitHub-App verbunden. Ein Wechsel würde deren Zugriff unterbrechen.");
    }

    // Imported apps use installation tokens. Preserve existing secrets only when rotating the same app's key.
    const sameApp = current?.appId === appId;
    const values = {
      ...app,
      privateKey: encrypt(privateKey),
      clientSecret: encrypt(""),
      webhookSecret: webhookSecret ? encrypt(webhookSecret) : null,
    };
    await db.insert(githubApp).values(values).onConflictDoUpdate({
      target: githubApp.id,
      set: {
        ...values,
        clientSecret: sameApp ? undefined : values.clientSecret,
        webhookSecret: sameApp && !webhookSecret ? undefined : values.webhookSecret,
      },
    });
    refresh();
    return { name: app.name };
  });
}

export async function disconnectGithubApp() {
  return run(async () => {
    await requireAdmin();
    const [inUse] = await db.select({ id: sites.id }).from(sites).where(eq(sites.source, "github")).limit(1);
    if (inUse) throw new Error("Es sind noch GitHub-Websites verbunden. Entferne sie zuerst.");
    await db.delete(githubApp);
    refresh();
    return null;
  });
}

export async function pendingInviteCount() {
  await requireAdmin();
  const rows = await db.select({ id: invites.id }).from(invites).where(gt(invites.expiresAt, new Date()));
  return rows.length;
}
