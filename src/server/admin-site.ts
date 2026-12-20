import "server-only";
import { cache } from "react";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { customers, deploys, memberships, siteRoles, sites, users } from "@/db/schema";
import { roleLabels } from "@/lib/kern-types";
import { standardRoles } from "@/lib/permissions";
import { requireAdmin } from "./auth";
import { installedPlugins } from "./plugins";

export const adminSite = cache(async (id: string) => {
  const admin = await requireAdmin();
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) return null;
  const [site] = await db.select({
    id: sites.id, name: sites.name, customerId: customers.id, customer: customers.name,
    liveUrl: sites.liveUrl, branch: sites.branch, source: sites.source, repoPath: sites.repoPath,
    githubRepo: sites.githubRepo, rootDir: sites.rootDir, lastSyncedAt: sites.lastSyncedAt,
    requireApproval: sites.requireApproval, createdAt: sites.createdAt,
  }).from(sites).leftJoin(customers, eq(sites.customerId, customers.id)).where(eq(sites.id, id));
  if (!site) return null;

  const [members, custom, [latest]] = await Promise.all([
    db.select({
      id: users.id, name: users.name, email: users.email, disabled: users.disabled,
      role: memberships.role, customRoleId: memberships.customRoleId, lastActiveAt: memberships.lastActiveAt,
    }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(memberships.siteId, site.id)).orderBy(users.name),
    db.select({ id: siteRoles.id, name: siteRoles.name }).from(siteRoles).where(eq(siteRoles.siteId, site.id)).orderBy(siteRoles.name),
    db.select({ status: deploys.status, createdAt: deploys.createdAt }).from(deploys)
      .where(eq(deploys.siteId, site.id)).orderBy(desc(deploys.createdAt)).limit(1),
  ]);
  const roles = [...standardRoles.map(role => ({ id: role, name: roleLabels[role] })), ...custom];
  const byId = new Map(roles.map(role => [role.id, role.name]));
  return {
    site,
    members: members.map(member => ({ ...member, label: byId.get(member.customRoleId ?? member.role) ?? "Unbekannte Rolle" })),
    roles: roles.map(role => ({ ...role, count: members.filter(m => (m.customRoleId ?? m.role) === role.id).length })),
    deploy: latest ? { status: latest.status, createdAt: latest.createdAt.toISOString() } : null,
    plugins: admin.canManagePlugins ? installedPlugins(site.id).map(({ id, name, version }) => ({ id, name, version })) : null,
  };
});
