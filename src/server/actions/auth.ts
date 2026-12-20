"use server";

import { saveAvatar } from "../avatar";
import { and, desc, eq, gt, ne } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { invites, loginCodes, memberships, sessions, sites, users } from "@/db/schema";
import { hasAccess } from "../login-access";
import { run } from "../action";
import { adminEmail, createSession, destroySession, getUser, hashToken, maySignUp, newLoginCode, requireUser, SESSION_COOKIE, userCount } from "../auth";
import { sendLoginCode } from "../mail";
import { clientIp, rateLimited } from "../public";
import { notify } from "../notifications";
import { revokeGrant } from "../oauth";
import { hostCustomer } from "../custom-domains";
import { deleteAccountWithMemberships } from "../team-access";
import { SITE_COOKIE } from "../sites";

function cleanEmail(email: unknown) {
  return String(email ?? "").trim().toLowerCase();
}

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;

function validEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Step 1 of signing in: mails a six-digit code.
 * kerncms is invite-only: unknown addresses get no code, except KERN_ADMIN_EMAIL
 * (or, in development without it, the very first person), whose account is created as admin.
 */
export async function requestLoginCode(input: { email: string; name?: string }) {
  return run(async () => {
    const email = cleanEmail(input.email);
    if (!validEmail(email)) throw new Error("Bitte gib eine gültige E-Mail-Adresse ein.");
    const ip = clientIp(new Request("http://x", { headers: await headers() }));
    if (rateLimited(`code:${email}`, 5, 15 * 60_000) || rateLimited(`code-ip:${ip}`, 20, 15 * 60_000)) {
      throw new Error("Zu viele Codes angefordert. Bitte warte ein paar Minuten.");
    }
    // Same rule as the login page: the form asks for a name only when the first account can be created.
    const firstRun = (await userCount()) === 0 && (!!adminEmail() || process.env.NODE_ENV !== "production");
    if (firstRun && !input.name?.trim()) throw new Error("Bitte gib deinen Namen ein.");
    const [user] = await db
      .select({ id: users.id, disabled: users.disabled, isAdmin: users.isAdmin })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    const signUp = !user && maySignUp(email, firstRun);
    // No mail for addresses without access: unknown, disabled, or no admin and no site left.
    // The answer is the same either way, so nobody can probe which accounts exist.
    if (!user && !signUp) return { firstRun };
    if (user && (user.disabled || !(await hasAccess(user.id, user.isAdmin, email)))) return { firstRun };
    const code = newLoginCode();
    await db.delete(loginCodes).where(eq(loginCodes.email, email));
    await db.insert(loginCodes).values({
      email,
      codeHash: hashToken(`${email}:${code}`),
      name: signUp ? input.name?.trim() || email.split("@")[0] : null,
      expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
    });
    try {
      await sendLoginCode(email, code);
    } catch (error) {
      console.error("[kern] Mailversand fehlgeschlagen:", error);
      throw new Error("Die E-Mail konnte nicht verschickt werden. Läuft der Mailserver?");
    }
    return { firstRun };
  });
}

/** Step 2: checks the code and signs in. */
export async function verifyLoginCode(input: { email: string; code: string; next?: string }) {
  const result = await run(async () => {
    const email = cleanEmail(input.email);
    const code = input.code.replace(/\D/g, "");
    const [row] = await db
      .select()
      .from(loginCodes)
      .where(and(eq(loginCodes.email, email), gt(loginCodes.expiresAt, new Date())))
      .orderBy(desc(loginCodes.createdAt))
      .limit(1);
    if (!row) throw new Error("Der Code stimmt nicht oder ist abgelaufen. Bitte fordere einen neuen an.");
    if (row.attempts >= MAX_ATTEMPTS) throw new Error("Zu viele Versuche. Bitte fordere einen neuen Code an.");
    if (row.codeHash !== hashToken(`${email}:${code}`)) {
      await db.update(loginCodes).set({ attempts: row.attempts + 1 }).where(eq(loginCodes.id, row.id));
      const left = MAX_ATTEMPTS - row.attempts - 1;
      throw new Error(left > 0 ? `Der Code stimmt nicht. Noch ${left} ${left === 1 ? "Versuch" : "Versuche"}.` : "Der Code stimmt nicht. Bitte fordere einen neuen an.");
    }
    await db.delete(loginCodes).where(eq(loginCodes.email, email));
    let [user] = await db.select({ id: users.id, isAdmin: users.isAdmin }).from(users).where(eq(users.email, email)).limit(1);
    if (!user) {
      if (!row.name || !maySignUp(email, (await userCount()) === 0)) throw new Error("Für diese E-Mail-Adresse gibt es kein Konto.");
      // KERN_ADMIN_EMAIL (or the very first account in development) runs the instance.
      [user] = await db.insert(users).values({ name: row.name, email, isAdmin: true, bootstrapAdmin: true }).returning({ id: users.id, isAdmin: users.isAdmin });
    } else if (!user.isAdmin && email === adminEmail()) {
      await db.update(users).set({ isAdmin: true }).where(eq(users.id, user.id));
    }
    await createSession(user.id);
    return null;
  });
  if (result.ok) redirect(input.next?.startsWith("/") && !input.next.startsWith("//") ? input.next : "/");
  return result;
}

export async function acceptInvite(input: { token: string; name?: string }) {
  const result = await run(async () => {
    const session = await getUser();
    const customer = await hostCustomer();
    const { invite, userId } = await db.transaction(async tx => {
      const [invite] = await tx.delete(invites)
        .where(and(eq(invites.id, hashToken(input.token)), gt(invites.expiresAt, new Date())))
        .returning();
      if (!invite) throw new Error("Diese Einladung ist abgelaufen oder wurde zurückgezogen.");
      if (customer) {
        const [site] = await tx.select({ id: sites.id }).from(sites).where(and(eq(sites.id, invite.siteId), eq(sites.customerId, customer.id)));
        if (!site) throw new Error("Die Einladung gilt für eine andere Website.");
      }
      if (session && session.email !== invite.email) throw new Error("Diese Einladung gilt für eine andere E-Mail-Adresse.");
      let userId = session?.id;
      if (!userId) {
        const [existing] = await tx.select().from(users).where(eq(users.email, invite.email)).limit(1);
        if (existing) throw new Error("Für diese E-Mail-Adresse gibt es schon ein Konto. Bitte melde dich zuerst an.");
        if (!input.name?.trim()) throw new Error("Bitte gib deinen Namen ein.");
        const [user] = await tx.insert(users).values({ name: input.name.trim(), email: invite.email }).returning();
        userId = user.id;
      }
      const [added] = await tx.insert(memberships)
        .values({ siteId: invite.siteId, userId, role: invite.role, customRoleId: invite.customRoleId })
        .onConflictDoNothing().returning();
      if (!added) throw new Error("Du bist bereits Mitglied dieser Website.");
      return { invite, userId };
    });
    if (!session) await createSession(userId);
    (await cookies()).set(SITE_COOKIE, invite.siteId, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 31_536_000 });
    const [user] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId));
    await notify(invite.siteId, null, "team", `${user?.name ?? invite.email} ist dem Team beigetreten`, "/settings?tab=team");
    return null;
  });
  if (result.ok) redirect("/");
  return result;
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function updateProfile(input: { name: string; email: string; avatar?: File | null }) {
  return run(async () => {
    const user = await requireUser();
    const email = cleanEmail(input.email);
    if (!input.name.trim()) throw new Error("Bitte gib deinen Namen ein.");
    if (!validEmail(email)) throw new Error("Bitte gib eine gültige E-Mail-Adresse ein.");
    const [taken] = await db.select({ id: users.id }).from(users).where(and(eq(users.email, email), ne(users.id, user.id)));
    if (taken) throw new Error("Diese E-Mail-Adresse wird schon verwendet.");
    if (input.avatar !== undefined) await saveAvatar(user.id, input.avatar);
    await db.update(users).set({ name: input.name.trim(), email }).where(eq(users.id, user.id));
    return null;
  });
}

export async function updatePreferences(preferences: Record<string, boolean>) {
  return run(async () => {
    const user = await requireUser();
    await db.update(users).set({ preferences: { ...user.preferences, ...preferences } }).where(eq(users.id, user.id));
    return null;
  });
}

/** Signs out every other browser. */
export async function revokeOtherSessions() {
  return run(async () => {
    const user = await requireUser();
    const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
    const removed = await db
      .delete(sessions)
      .where(and(eq(sessions.userId, user.id), ne(sessions.id, hashToken(token))))
      .returning({ id: sessions.id });
    return removed.length;
  });
}

/** Removes an app's access (MCP connector, OAuth). */
export async function disconnectApp(grantId: string) {
  return run(async () => {
    const user = await requireUser();
    await revokeGrant(user.id, grantId);
    return null;
  });
}

/** Deletes the own account. The user confirms by typing their email address. */
export async function deleteAccount(input: { confirmEmail: string }) {
  const result = await run(async () => {
    const session = await requireUser();
    const [user] = await db.select().from(users).where(eq(users.id, session.id));
    if (cleanEmail(input.confirmEmail) !== user.email) throw new Error("Die E-Mail-Adresse stimmt nicht.");
    await deleteAccountWithMemberships(user.id);
    await saveAvatar(user.id, null).catch(console.error);
    (await cookies()).delete(SESSION_COOKIE);
    return null;
  });
  if (result.ok) redirect("/login");
  return result;
}
