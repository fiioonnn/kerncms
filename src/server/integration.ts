import "server-only";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { customers, sites } from "@/db/schema";
import { parseConfig, summarizeConfig } from "./config";
import { cleanCustomer, UUID } from "./customers";
import { cmsOrigin } from "./custom-domains";
import { GitError } from "./git";
import { getGithubApp, listInstallations, readRemoteConfig, validRootDir } from "./github";
import { INTEGRATION_SCOPE, userFromBearer } from "./oauth";
import { connectGithubSiteCore, findGithubSite } from "./sites";

/*
 * Machine API for other apps (e.g. a CRM) that create customers and connect their websites.
 * Secured by an OAuth token that an administrator granted in kerncms (scope kerncms:integration,
 * see server/oauth.ts and the consent screen at /oauth/authorize) instead of a session; the routes
 * live in src/app/api/integration/ and reuse the same logic as the admin actions.
 */

const MAX_BODY = 20_000;

/* ---------- Answers ---------- */

const NO_STORE = { "Cache-Control": "no-store" };

export function reply(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

export function fail(error: string, status = 200, extra: Record<string, unknown> = {}) {
  return reply({ ok: false, error, ...extra }, status);
}

/** A malformed request: answered with 400 and the message. */
export class InputError extends Error {}

/** Message safe to send back and to log: no credentials from git command lines, no database internals. */
function describe(error: unknown) {
  if (error instanceof Error && error.name === "PostgresError") return "Datenbankfehler.";
  const message = error instanceof Error ? error.message : String(error);
  return (message.replace(/basic\s+[A-Za-z0-9+/=]{8,}/gi, "basic ***").replace(/\s+/g, " ").trim().slice(0, 300) || "Etwas ist schiefgelaufen.");
}

/* ---------- Auth ---------- */

/**
 * Null when the request carries a token granted for the integration by a user who is still an
 * administrator, otherwise the answer to send: 401 for a missing, wrong or expired token (the app
 * refreshes it or asks to connect again), 403 when the one who granted it isn't an administrator any more.
 */
export async function authorize(request: Request): Promise<Response | null> {
  const user = await userFromBearer(request, INTEGRATION_SCOPE);
  if (!user) return reply({ ok: false, error: "Ungültiges oder fehlendes Token." }, 401);
  if (!user.isAdmin) return reply({ ok: false, error: "Das Konto, das die Verbindung erlaubt hat, ist kein Administrator mehr." }, 403);
  return null;
}

/** Authorizes, reads the JSON body (unless `hasBody` is false) and turns failures into answers. */
export async function handle(request: Request, run: (body: Record<string, unknown>) => Promise<Response>, hasBody = true) {
  const denied = await authorize(request);
  if (denied) return denied;
  try {
    let body: Record<string, unknown> = {};
    if (hasBody) {
      const text = await request.text();
      if (text.length > MAX_BODY) return fail("Die Anfrage ist zu groß.", 413);
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        return fail("Der Body muss gültiges JSON sein.", 400);
      }
      if (!isObject(data)) return fail("Der Body muss ein JSON-Objekt sein.", 400);
      body = data;
    }
    return await run(body);
  } catch (error) {
    if (error instanceof InputError) return fail(error.message, 400);
    console.error("[kern] Integration:", describe(error));
    return fail(describe(error), 500);
  }
}

function refresh() {
  try {
    revalidatePath("/", "layout");
  } catch {
    // Outside a request there is no cache to refresh.
  }
}

/* ---------- Input ---------- */

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A trimmed string field; optional ones default to "". */
function field(source: Record<string, unknown>, key: string, opts: { max: number; required?: boolean; label?: string }) {
  const label = opts.label ?? key;
  const value = source[key];
  if (value === undefined || value === null) {
    if (opts.required) throw new InputError(`„${label}“ fehlt.`);
    return "";
  }
  if (typeof value !== "string") throw new InputError(`„${label}“ muss ein Text sein.`);
  const trimmed = value.trim();
  if (opts.required && !trimmed) throw new InputError(`„${label}“ darf nicht leer sein.`);
  if (trimmed.length > opts.max) throw new InputError(`„${label}“ ist zu lang (höchstens ${opts.max} Zeichen).`);
  return trimmed;
}

const REPO = /^[\w.-]+\/[\w.-]+$/;
const BRANCH = /^[A-Za-z0-9_][\w./+@-]*$/;

export type SiteRef = { repo: string; branch: string; rootDir: string; installationId: string | null };

export function parseSiteRef(body: Record<string, unknown>): SiteRef {
  const repo = field(body, "repo", { max: 140, required: true });
  if (!REPO.test(repo) || repo.split("/").some((part) => part === "." || part === "..")) {
    throw new InputError("„repo“ muss die Form owner/name haben.");
  }
  const branch = field(body, "branch", { max: 200, required: true });
  if (!BRANCH.test(branch) || branch.includes("..") || branch.endsWith("/") || branch.endsWith(".lock")) {
    throw new InputError("„branch“ ist kein gültiger Branch-Name.");
  }
  if (typeof body.rootDir !== "string") throw new InputError("„rootDir“ fehlt (leer für das Hauptverzeichnis des Repositorys).");
  const rootDir = field(body, "rootDir", { max: 100 }).replace(/^\/+|\/+$/g, "");
  if (!validRootDir(rootDir)) throw new InputError(`„rootDir“: Der Ordner „${rootDir}“ kann keine Website enthalten.`);
  let installationId: string | null = null;
  const raw = body.installationId;
  if (raw !== undefined && raw !== null && raw !== "") {
    const id = typeof raw === "number" && Number.isSafeInteger(raw) ? String(raw) : typeof raw === "string" ? raw.trim() : "";
    if (!/^\d{1,20}$/.test(id)) throw new InputError("„installationId“ muss eine Zahl sein.");
    installationId = id;
  }
  return { repo, branch, rootDir, installationId };
}

/** `externalId` is Aquisa's own id: the customer made from it before is the one meant, else it is made with it. */
export type CustomerRef = { id: string | null; externalId: string | null; data: ReturnType<typeof cleanCustomer> | null };

/** `customer.id` points at an existing customer (its fields are not touched); otherwise the fields describe a new one. */
export function parseCustomer(value: unknown): CustomerRef {
  if (!isObject(value)) throw new InputError("„customer“ fehlt.");
  const id = field(value, "id", { max: 36, label: "customer.id" });
  if (id) {
    if (!UUID.test(id)) throw new InputError("„customer.id“ ist keine gültige Kunden-ID.");
    return { id, externalId: null, data: null };
  }
  const externalId = field(value, "externalId", { max: 36, label: "customer.externalId" }).toLowerCase();
  if (externalId && !UUID.test(externalId)) throw new InputError("„customer.externalId“ ist keine gültige ID.");
  const input = {
    name: field(value, "name", { max: 200, required: true, label: "customer.name" }),
    contactName: field(value, "contactName", { max: 200, label: "customer.contactName" }),
    contactEmail: field(value, "contactEmail", { max: 254, label: "customer.contactEmail" }),
    phone: field(value, "phone", { max: 60, label: "customer.phone" }),
    notes: field(value, "notes", { max: 5000, label: "customer.notes" }),
  };
  try {
    return { id: null, externalId: externalId || null, data: cleanCustomer(input) };
  } catch (error) {
    throw new InputError((error as Error).message);
  }
}

/* ---------- GitHub ---------- */

/** The given installation, or the only one the GitHub App has. */
async function pickInstallation(requested: string | null): Promise<{ id: string } | { error: string }> {
  if (requested) return { id: requested };
  if (!(await getGithubApp())) return { error: "Die GitHub App ist in kerncms noch nicht eingerichtet." };
  const installations = await listInstallations();
  if (installations.length === 0) return { error: "Die GitHub App ist bei keinem Konto installiert." };
  if (installations.length > 1) {
    return { error: `Die GitHub App hat mehrere Installationen (${installations.map((i) => `${i.account}: ${i.id}`).join(", ")}). Bitte „installationId“ angeben.` };
  }
  return { id: installations[0].id };
}

export async function integrationStatus() {
  if (!(await getGithubApp())) return reply({ ok: true, version: 1, github: { configured: false, installations: [] } });
  try {
    const installations = (await listInstallations()).map((i) => ({ id: i.id, account: i.account }));
    return reply({ ok: true, version: 1, github: { configured: true, installations } });
  } catch (error) {
    console.error("[kern] Integration:", describe(error));
    return fail(`GitHub konnte nicht abgefragt werden: ${describe(error)}`, 502);
  }
}

/** Reads and checks kern.config.yaml of a repository folder; a missing or invalid config is an answer, not an error. */
export async function inspectSite(ref: SiteRef) {
  try {
    const installation = await pickInstallation(ref.installationId);
    if ("error" in installation) return fail(installation.error);
    const source = await readRemoteConfig(installation.id, ref.repo, ref.branch, ref.rootDir);
    const { name, key, url, blocks, collections, globals, forms } = summarizeConfig(parseConfig(source));
    const connected = await findGithubSite(ref.repo, ref.rootDir);
    return reply({ ok: true, site: { name, key, url, blocks, collections, globals, forms }, connectedAs: connected?.name ?? null });
  } catch (error) {
    return fail(describe(error));
  }
}

/* ---------- Customers ---------- */

/**
 * Creates (or finds) just the customer, before its website exists. Safe to repeat: an existing id is
 * used as it is, and the customer made from the same Aquisa id before is the one meant.
 */
export async function ensureCustomer(customer: CustomerRef) {
  let customerId = customer.id;
  if (customerId) {
    const [row] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, customerId)).limit(1);
    if (!row) return fail("Diesen Kunden gibt es nicht.", 404);
  } else if (customer.externalId) {
    const [row] = await db.select({ id: customers.id }).from(customers).where(eq(customers.aquisaId, customer.externalId)).limit(1);
    customerId = row?.id ?? null;
  }
  let created = false;
  if (!customerId) {
    const [row] = await db
      .insert(customers)
      .values({ ...customer.data!, ...(customer.externalId ? { aquisaId: customer.externalId } : {}) })
      .returning({ id: customers.id });
    customerId = row.id;
    created = true;
    refresh();
  }
  const origin = await cmsOrigin(null);
  return reply({ ok: true, customerId, created: { customer: created }, customerUrl: `${origin}/admin/customers/${customerId}` });
}

/* ---------- Linking ---------- */

/**
 * Creates (or finds) the customer and connects the site to it. Safe to repeat: an existing customer id is
 * used as it is, a site that is already connected is only assigned to the customer.
 */
export async function linkSite(customer: CustomerRef, ref: SiteRef) {
  const existing = await findGithubSite(ref.repo, ref.rootDir);
  let knownId = customer.id;
  if (knownId) {
    const [row] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, knownId)).limit(1);
    if (!row) return fail("Diesen Kunden gibt es nicht.", 404);
  } else if (customer.externalId) {
    // Taken over from Aquisa's list in kerncms before: that's the customer.
    const [row] = await db.select({ id: customers.id }).from(customers).where(eq(customers.aquisaId, customer.externalId)).limit(1);
    knownId = row?.id ?? null;
  }
  // Another customer already owns the site: don't take it away, and don't create a customer for nothing.
  if (existing?.customerId && existing.customerId !== knownId) {
    return fail(`${ref.repo}${ref.rootDir ? `/${ref.rootDir}` : ""} ist schon als „${existing.name}“ mit einem anderen Kunden verbunden.`, 409, {
      customerId: existing.customerId,
      siteId: existing.id,
    });
  }

  let customerId = knownId;
  let customerCreated = false;
  if (!customerId) {
    const [row] = await db
      .insert(customers)
      .values({ ...customer.data!, ...(customer.externalId ? { aquisaId: customer.externalId } : {}) })
      .returning({ id: customers.id });
    customerId = row.id;
    customerCreated = true;
    refresh();
  }
  const failure = (error: string, status = 200) => fail(error, status, { customerId, created: { customer: customerCreated, site: false } });

  let site = existing;
  let siteCreated = false;
  try {
    if (site) {
      if (site.customerId !== customerId) {
        [site] = await db.update(sites).set({ customerId }).where(eq(sites.id, site.id)).returning();
      }
    } else {
      const installation = await pickInstallation(ref.installationId);
      if ("error" in installation) return failure(installation.error);
      try {
        site = await connectGithubSiteCore({ installationId: installation.id, repo: ref.repo, branch: ref.branch, rootDir: ref.rootDir, customerId });
        siteCreated = true;
      } catch (error) {
        // A parallel request may have connected it in the meantime: then this one is a repeat.
        site = await findGithubSite(ref.repo, ref.rootDir);
        if (!site || (site.customerId && site.customerId !== customerId)) throw error;
        if (!site.customerId) {
            [site] = await db.update(sites).set({ customerId }).where(eq(sites.id, site.id)).returning();
        }
      }
    }
  } catch (error) {
    console.error("[kern] Integration:", describe(error));
    return failure(describe(error), error instanceof GitError || (error instanceof Error && error.name === "PostgresError") ? 502 : 200);
  }
  refresh();

  const origin = await cmsOrigin(null);
  return reply({
    ok: true,
    customerId,
    siteId: site.id,
    siteName: site.name,
    created: { customer: customerCreated, site: siteCreated },
    customerUrl: `${origin}/admin/customers/${customerId}`,
    siteUrl: `${origin}/admin/sites`,
  });
}
