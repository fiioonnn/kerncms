"use server";

import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse, type RegistrationResponseJSON, type AuthenticationResponseJSON } from "@simplewebauthn/server";
import { and, eq, gt, lt, isNull } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { passkeys, passkeyChallenges, users } from "@/db/schema";
import { createSession, hashToken, newToken, requireUser } from "../auth";
import { appOrigin, hostCustomer, cmsOrigin } from "../custom-domains";
import { hasAccess } from "../login-access";
import { clientIp, rateLimited } from "../public";

async function relyingParty() {
  const h = await headers();
  const customer = await hostCustomer();
  const configured = customer ? await cmsOrigin(customer.id) : appOrigin() ||
    (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "");
  const url = new URL(configured);
  if (h.get("origin") !== url.origin || (url.protocol !== "https:" && url.hostname !== "localhost")) {
    throw new Error("Unbekannte Anmeldeadresse");
  }
  return { origin: url.origin, rpID: url.hostname };
}

const cookie = "kern_passkey";
async function issue(challenge: string, origin: string, userId: string | null) {
  const ip = clientIp(new Request(origin, { headers: await headers() }));
  if (rateLimited("passkey:" + ip, 60, 60000)) throw new Error("Bitte kurz warten.");
  const token = newToken();
  await db.delete(passkeyChallenges).where(lt(passkeyChallenges.expiresAt, new Date()));
  await db.insert(passkeyChallenges).values({
    id: hashToken(token), challenge, userId, origin, expiresAt: new Date(Date.now() + 180000),
  });
  (await cookies()).set(cookie, token, { httpOnly: true, secure: origin.startsWith("https:"), sameSite: "strict", path: "/", maxAge: 180 });
}

async function consume(origin: string, userId: string | null) {
  const jar = await cookies();
  const token = jar.get(cookie)?.value;
  if (!token) throw new Error("Abgelaufen");
  jar.delete(cookie);
  const c = passkeyChallenges;
  const [row] = await db.delete(c).where(and(eq(c.id, hashToken(token)), eq(c.origin, origin),
    userId ? eq(c.userId, userId) : isNull(c.userId), gt(c.expiresAt, new Date()))).returning();
  if (!row) throw new Error("Abgelaufen");
  return row.challenge;
}

export async function startEnrollment() {
  const user = await requireUser();
  const { origin, rpID } = await relyingParty();
  const existing = await db.select({ id: passkeys.id }).from(passkeys)
    .where(and(eq(passkeys.userId, user.id), eq(passkeys.rpId, rpID)));
  const options = await generateRegistrationOptions({
    rpID, rpName: "kernCMS", userID: new TextEncoder().encode(user.id),
    userName: user.email, userDisplayName: user.name, excludeCredentials: existing,
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  await issue(options.challenge, origin, user.id);
  return options;
}

export async function finishEnrollment(response: RegistrationResponseJSON) {
  const user = await requireUser();
  const { origin, rpID } = await relyingParty();
  const check = await verifyRegistrationResponse({
    response, expectedOrigin: origin, expectedRPID: rpID,
    expectedChallenge: await consume(origin, user.id), requireUserVerification: true,
  });
  if (!check.verified) throw new Error("Registrierung fehlgeschlagen");
  const { credential } = check.registrationInfo;
  await db.insert(passkeys).values({ id: credential.id, userId: user.id, rpId: rpID,
    publicKey: Buffer.from(credential.publicKey).toString("base64url"), counter: String(credential.counter) });
  revalidatePath("/settings");
}

export async function removePasskey(id: string) {
  const user = await requireUser();
  await db.delete(passkeys).where(and(eq(passkeys.id, id), eq(passkeys.userId, user.id)));
  revalidatePath("/settings");
}

export async function startPasskeyLogin() {
  const { origin, rpID } = await relyingParty();
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  await issue(options.challenge, origin, null);
  return options;
}

export async function finishPasskeyLogin(response: AuthenticationResponseJSON) {
  const { origin, rpID } = await relyingParty();
  const expectedChallenge = await consume(origin, null);
  const [row] = await db.select({ key: passkeys, email: users.email, admin: users.isAdmin })
    .from(passkeys).innerJoin(users, eq(users.id, passkeys.userId))
    .where(and(eq(passkeys.id, response.id), eq(passkeys.rpId, rpID), eq(users.disabled, false)));
  if (!row) return false;
  const { key } = row;
  if (response.response.userHandle !== Buffer.from(key.userId).toString("base64url")) return false;
  const check = await verifyAuthenticationResponse({
    response, expectedOrigin: origin, expectedRPID: rpID, expectedChallenge, requireUserVerification: true,
    credential: { id: key.id, publicKey: new Uint8Array(Buffer.from(key.publicKey, "base64url")), counter: Number(key.counter) },
  });
  if (!check.verified || !(await hasAccess(key.userId, row.admin, row.email))) return false;
  const [updated] = await db.update(passkeys).set({ counter: String(check.authenticationInfo.newCounter) })
    .where(and(eq(passkeys.id, key.id), eq(passkeys.counter, key.counter))).returning({ id: passkeys.id });
  if (!updated) return false;
  await createSession(key.userId);
  return true;
}
