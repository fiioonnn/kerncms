import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { memberships, invites } from "@/db/schema";
import { adminEmail } from "./auth";

/** Admins (or KERN_ADMIN_EMAIL) and members of at least one site can sign in. */
export async function hasAccess(userId: string, isAdmin: boolean, email: string) {
  if (isAdmin || email === adminEmail()) return true;
  const [member] = await db.select({ siteId: memberships.siteId }).from(memberships).where(eq(memberships.userId, userId)).limit(1);
  if (member) return true;
  const [pending] = await db.select({ id: invites.id }).from(invites).where(and(eq(invites.email, email), gt(invites.expiresAt, new Date()))).limit(1);
  return !!pending;
}
