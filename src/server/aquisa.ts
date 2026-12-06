import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { aquisaConnection, customers } from "@/db/schema";
import { decrypt, encrypt } from "./crypto";

/*
 * Aquisa, the CRM the agency finds customers with. kerncms is an OAuth client of it: an administrator
 * enters Aquisa's address, is sent to Aquisa's approval page (where only an Aquisa admin can say yes)
 * and comes back with a token that may only read Aquisa's customer list. That list is offered when a
 * customer is created, so one can be taken over from Aquisa instead of typed in again.
 */

export const CALLBACK_PATH = "/api/aquisa/callback";
/** Holds the half-finished connection while the administrator is on Aquisa's page. */
export const PENDING_COOKIE = "kern_aquisa_oauth";
export const PENDING_MAX_AGE = 10 * 60;

export type AquisaErrorCode = "notconnected" | "reconnect" | "network" | "rejected";

export class AquisaError extends Error {
  constructor(
    readonly code: AquisaErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export type Pending = { state: string; verifier: string; clientId: string; redirectUri: string; url: string };

export function parsePending(raw: string | undefined): Pending | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<Pending>;
    return typeof p.state === "string" && typeof p.verifier === "string" && typeof p.clientId === "string" && typeof p.redirectUri === "string" && typeof p.url === "string"
      ? (p as Pending)
      : null;
  } catch {
    return null;
  }
}

/** https anywhere, plain http only on this machine. Returns the address without a trailing slash, or null. */
export function normalizeAquisaUrl(input: string): string | null {
  try {
    const url = new URL(input.trim());
    if (url.username || url.password || url.search || url.hash) return null;
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
    return (url.origin + url.pathname).replace(/\/+$/, "");
  } catch {
    return null;
  }
}

const s256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

/* ---------- The connection ---------- */

export async function getConnection() {
  const [row] = await db.select().from(aquisaConnection).where(eq(aquisaConnection.id, "default"));
  return row ?? null;
}

/** For the pages: whether it's connected and to what, never the token. */
export async function aquisaStatus() {
  const row = await getConnection();
  return row ? { connected: true as const, url: row.url, connectedAt: row.connectedAt } : { connected: false as const };
}

export async function disconnectAquisa() {
  await db.delete(aquisaConnection);
}

async function post(url: string, path: string, body: Record<string, string> | { json: unknown }) {
  try {
    return await fetch(`${url}${path}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "json" in body ? "application/json" : "application/x-www-form-urlencoded" },
      body: "json" in body ? JSON.stringify(body.json) : new URLSearchParams(body),
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new AquisaError("network", "Aquisa ist nicht erreichbar. Prüfe die Adresse.");
  }
}

/** Registers kerncms at Aquisa; gives the address of Aquisa's approval page and what to remember until the answer comes back. */
export async function beginConnect(url: string, origin: string): Promise<{ authorizeUrl: string; pending: Pending }> {
  const redirectUri = `${origin.replace(/\/+$/, "")}${CALLBACK_PATH}`;
  const res = await post(url, "/api/oauth/register", { json: { client_name: "kerncms", redirect_uris: [redirectUri] } });
  const body = (await res.json().catch(() => null)) as { client_id?: unknown } | null;
  if (!res.ok || typeof body?.client_id !== "string") throw new AquisaError("rejected", `Aquisa hat die Anmeldung nicht angenommen (${res.status}). Ist das die Adresse von Aquisa?`);
  const pending: Pending = {
    state: randomBytes(24).toString("base64url"),
    verifier: randomBytes(32).toString("base64url"),
    clientId: body.client_id,
    redirectUri,
    url,
  };
  const authorize = new URL(`${url}/api/oauth/authorize`);
  authorize.search = new URLSearchParams({
    response_type: "code",
    client_id: pending.clientId,
    redirect_uri: redirectUri,
    code_challenge: s256(pending.verifier),
    code_challenge_method: "S256",
    scope: "customers",
    state: pending.state,
  }).toString();
  return { authorizeUrl: authorize.toString(), pending };
}

/** An administrator of Aquisa approved: trades the code for the token and keeps it (encrypted). */
export async function completeConnect(pending: Pending, code: string, userId: string) {
  const res = await post(pending.url, "/api/oauth/token", {
    grant_type: "authorization_code",
    code,
    client_id: pending.clientId,
    redirect_uri: pending.redirectUri,
    code_verifier: pending.verifier,
  });
  const body = (await res.json().catch(() => null)) as { access_token?: unknown } | null;
  if (!res.ok || typeof body?.access_token !== "string") throw new AquisaError("rejected", `Aquisa hat kein Token herausgegeben (${res.status}).`);
  const values = { url: pending.url, clientId: pending.clientId, token: encrypt(body.access_token), connectedBy: userId, connectedAt: new Date() };
  await db.insert(aquisaConnection).values({ id: "default", ...values }).onConflictDoUpdate({ target: aquisaConnection.id, set: values });
}

/* ---------- The customer list ---------- */

export type AquisaCustomer = {
  id: string;
  name: string;
  trade: string;
  city: string;
  contactName: string;
  contactEmail: string;
  phone: string;
  notes: string;
  /** Already a customer here: taken over before, or made from Aquisa. */
  inKerncms: boolean;
};

/** Aquisa's customers (filtered by `q`), each marked when kerncms has it already. */
export async function listAquisaCustomers(q: string): Promise<AquisaCustomer[]> {
  const connection = await getConnection();
  if (!connection) throw new AquisaError("notconnected", "kerncms ist nicht mit Aquisa verbunden.");
  let res: Response;
  try {
    res = await fetch(`${connection.url}/api/integration/customers?${new URLSearchParams({ q: q.trim().slice(0, 100) })}`, {
      headers: { Authorization: `Bearer ${decrypt(connection.token)}`, Accept: "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new AquisaError("network", "Aquisa ist nicht erreichbar.");
  }
  if (res.status === 401) throw new AquisaError("reconnect", "Die Verbindung zu Aquisa ist abgelaufen oder wurde dort entfernt. Verbinde sie unter Admin → Aquisa neu.");
  const body = (await res.json().catch(() => null)) as { ok?: boolean; customers?: Record<string, unknown>[] } | null;
  if (!res.ok || !body?.ok || !Array.isArray(body.customers)) throw new AquisaError("rejected", `Aquisa hat die Kundenliste nicht herausgegeben (${res.status}).`);

  const taken = new Set((await db.select({ id: customers.aquisaId }).from(customers)).map((c) => c.id).filter((id): id is string => Boolean(id)));
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return body.customers
    .filter((c) => typeof c?.id === "string" && typeof c?.name === "string")
    .map((c) => ({
      id: c.id as string,
      name: c.name as string,
      trade: text(c.trade),
      city: text(c.city),
      contactName: text(c.contactName),
      contactEmail: text(c.contactEmail),
      phone: text(c.phone),
      notes: text(c.notes),
      inKerncms: taken.has(c.id as string),
    }));
}
