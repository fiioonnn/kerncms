import "server-only";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { invites, memberships, siteRoles, sites, users } from "@/db/schema";
import { teamPolicy } from "./team-policy";
import type { Permission } from "@/lib/permissions";
import { ForbiddenError, getSiteContext, type SiteContext } from "./sites";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Serialize team changes per site, then re-read the actor and all affected
// assignments. In particular two owners must not remove one another at once.
async function teamAccess(tx: Tx, { site, user }: SiteContext, permission: Permission | "leave") {
  const siteId = site.id;
  const [locked] = await tx.select().from(sites).where(eq(sites.id, siteId)).for("update");
  if (!locked || locked.customerId !== site.customerId) throw new ForbiddenError();
  const members = await tx.select().from(memberships).where(eq(memberships.siteId, siteId)).for("update");
  const roles = await tx.select().from(siteRoles).where(eq(siteRoles.siteId, siteId));
  const policy = teamPolicy(user, permission, members, roles);
  const now = new Date();
  const pending = await tx
    .select()
    .from(invites)
    .where(and(eq(invites.siteId, siteId), gt(invites.expiresAt, now)));
  const memberWhere = (id: string) => and(eq(memberships.siteId, siteId), eq(memberships.userId, id));
  return { tx, site, user, siteId, members, roles, pending, memberWhere, ...policy };
}

export async function withTeam<T>(permission: Permission | "leave", fn: (team: Awaited<ReturnType<typeof teamAccess>>) => Promise<T>, expectedSite: string) {
  const ctx = await getSiteContext();
  if (expectedSite !== ctx.site.id) throw new ForbiddenError("Website gewechselt. Bitte lade die Seite neu.");
  return db.transaction(async (tx) => fn(await teamAccess(tx, ctx, permission)));
}

// Call with the site's lock held. Also used by platform account administration.
export async function protectOwner(tx: Tx, siteId: string, userId: string) {
  const owners = await tx
    .select({ target: sql<boolean>`${memberships.userId} = ${userId}::uuid` })
    .from(memberships)
    .where(and(eq(memberships.siteId, siteId), eq(memberships.role, "owner")));
  if (owners.length === 1 && owners[0].target) {
    throw new Error("Die Website braucht mindestens einen Inhaber. Übertrage sie zuerst.");
  }
}

export function deleteAccountWithMemberships(userId: string) {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    const rows = await tx
      .select({ id: sites.id })
      .from(sites)
      .innerJoin(memberships, eq(memberships.siteId, sites.id))
      .where(eq(memberships.userId, userId))
      .orderBy(sites.id)
      .for("update", { of: sites });
    for (const site of rows) await protectOwner(tx, site.id, userId);
    await tx.delete(users).where(eq(users.id, userId));
  });
}
