import "server-only";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/rest";
import { eq } from "drizzle-orm";
import { parse } from "yaml";
import { db } from "@/db";
import { githubApp, sites, type Site } from "@/db/schema";
import { decrypt } from "./crypto";
import { CONFIG_FILE } from "./config";
import { DATA_DIR, DRAFT_BRANCH, git, showFile, withSiteLock } from "./git";

/** Top-level folder names that can hold a site (and be part of a branch name). */
const FOLDER = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function validRootDir(folder: string) {
  return folder === "" || (FOLDER.test(folder) && !folder.endsWith(".lock") && !folder.includes(".."));
}

/**
 * The draft branch on GitHub. Locally every site has its own clone with its own kern/draft; sites in
 * the same repository (monorepo folders) need separate names on GitHub so they don't overwrite each other.
 */
export function remoteDraftBranch(site: Pick<Site, "rootDir">) {
  return site.rootDir ? `kern/sites/${site.rootDir}/draft` : DRAFT_BRANCH;
}

function configPath(rootDir: string) {
  return rootDir ? `${rootDir}/${CONFIG_FILE}` : CONFIG_FILE;
}

/* ---------- App credentials ---------- */

export type GithubAppConfig = { appId: string; slug: string; name: string; privateKey: string; clientId: string; owner: string | null };

export async function getGithubApp(): Promise<GithubAppConfig | null> {
  const [row] = await db.select().from(githubApp).where(eq(githubApp.id, "default")).limit(1);
  if (row) {
    return { appId: row.appId, slug: row.slug, name: row.name, privateKey: decrypt(row.privateKey), clientId: row.clientId, owner: row.owner };
  }
  if (process.env.GITHUB_APP_ID && process.env.GITHUB_APP_PRIVATE_KEY) {
    return {
      appId: process.env.GITHUB_APP_ID,
      slug: process.env.GITHUB_APP_SLUG ?? "",
      name: process.env.GITHUB_APP_SLUG ?? "GitHub App",
      privateKey: process.env.GITHUB_APP_PRIVATE_KEY.replace(/\\n/g, "\n"),
      clientId: process.env.GITHUB_APP_CLIENT_ID ?? "",
      owner: null,
    };
  }
  return null;
}

async function requireApp() {
  const app = await getGithubApp();
  if (!app) throw new Error("Die GitHub App ist noch nicht eingerichtet. Ein Admin kann sie unter Admin → GitHub anlegen.");
  return app;
}

function appOctokit({ appId, privateKey }: Pick<GithubAppConfig, "appId" | "privateKey">) {
  return new Octokit({ authStrategy: createAppAuth, auth: { appId, privateKey } });
}

/** Verify the supplied credentials before replacing anything in the database. */
export async function verifyGithubApp(appId: string, privateKey: string) {
  let app;
  try {
    const octokit = appOctokit({ appId, privateKey });
    const { data } = await octokit.apps.getAuthenticated({ request: { timeout: 15_000 } });
    app = data;
  } catch (error) {
    // Never pass Octokit request details or key parsing errors to the action logger.
    const status = (error as { status?: number }).status;
    if (status === 403 || status === 429 || (status && status >= 500)) {
      throw new Error("GitHub ist gerade nicht erreichbar. Bitte versuche es später erneut.");
    }
    throw new Error("GitHub konnte die App nicht bestätigen. Prüfe die App-ID und die zugehörige PEM-Datei.");
  }
  if (!app?.slug || String(app.id) !== appId) throw new Error("Die App-ID stimmt nicht mit der GitHub-App überein.");
  if (app.permissions.contents !== "write") {
    throw new Error("Gib der App auf GitHub unter „Repository permissions“ für „Contents“ Lese- und Schreibzugriff.");
  }
  return { appId, name: app.name, slug: app.slug, owner: accountName(app.owner), clientId: app.client_id ?? "" };
}

const tokens = ((globalThis as { __kernGhTokens?: Map<string, { token: string; expires: number }> }).__kernGhTokens ??= new Map());

/** Short-lived installation token, cached until 5 minutes before it expires. */
export async function installationToken(installationId: string) {
  const cached = tokens.get(installationId);
  if (cached && cached.expires - Date.now() > 5 * 60_000) return cached.token;
  const app = await requireApp();
  const auth = createAppAuth({ appId: app.appId, privateKey: app.privateKey });
  const result = await auth({ type: "installation", installationId: Number(installationId) });
  tokens.set(installationId, { token: result.token, expires: new Date(result.expiresAt).getTime() });
  return result.token;
}

export async function installationOctokit(installationId: string) {
  return new Octokit({ auth: await installationToken(installationId) });
}

/* ---------- Browsing ---------- */

function accountName(account: unknown) {
  const a = account as { login?: string; slug?: string; name?: string } | null;
  return a?.login ?? a?.slug ?? a?.name ?? "unbekannt";
}

export async function listInstallations() {
  const octokit = appOctokit(await requireApp());
  const { data } = await octokit.apps.listInstallations({ per_page: 100 });
  return data.map((i) => ({
    id: String(i.id),
    account: accountName(i.account),
    type: i.target_type,
    avatar: i.account && "avatar_url" in i.account ? i.account.avatar_url : null,
  }));
}

export type GithubRepo = { fullName: string; private: boolean; defaultBranch: string; updatedAt: string | null; description: string | null };

export async function listRepos(installationId: string): Promise<GithubRepo[]> {
  const octokit = await installationOctokit(installationId);
  const repos = await octokit.paginate(octokit.apps.listReposAccessibleToInstallation, { per_page: 100 });
  return repos
    .map((r) => ({ fullName: r.full_name, private: r.private, defaultBranch: r.default_branch, updatedAt: r.pushed_at ?? r.updated_at ?? null, description: r.description }))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function listBranches(installationId: string, fullName: string) {
  const octokit = await installationOctokit(installationId);
  const [owner, repo] = fullName.split("/");
  const branches = await octokit.paginate(octokit.repos.listBranches, { owner, repo, per_page: 100 });
  return branches.map((b) => b.name).filter((name) => !name.startsWith("kern/"));
}

async function remoteFile(octokit: Octokit, fullName: string, branch: string, file: string) {
  const [owner, repo] = fullName.split("/");
  try {
    const { data } = await octokit.repos.getContent({ owner, repo, path: file, ref: branch });
    if (Array.isArray(data) || data.type !== "file") return null;
    return Buffer.from(data.content, "base64").toString("utf8");
  } catch {
    return null;
  }
}

/** Reads kern.config.yaml (of the repository root or a top-level folder) straight from GitHub, before anything is cloned. */
export async function readRemoteConfig(installationId: string, fullName: string, branch: string, rootDir = "") {
  const source = await remoteFile(await installationOctokit(installationId), fullName, branch, configPath(rootDir));
  if (source === null) throw new Error(`In ${fullName} fehlt ${configPath(rootDir)} auf dem Branch ${branch}.`);
  return source;
}

/**
 * Websites in a repository: kern.config.yaml in the root and/or in top-level folders (monorepo).
 * Returns the folder ("" = root) and the config source of each.
 */
export async function findRemoteSites(installationId: string, fullName: string, branch: string) {
  const octokit = await installationOctokit(installationId);
  const [owner, repo] = fullName.split("/");
  let entries: { name: string; type: string }[];
  try {
    const { data } = await octokit.repos.getContent({ owner, repo, path: "", ref: branch });
    entries = Array.isArray(data) ? data : [];
  } catch {
    throw new Error(`${fullName} hat keinen Branch ${branch} oder ist leer.`);
  }
  const folders = entries
    .filter((e) => e.type === "dir" && validRootDir(e.name) && !e.name.startsWith(".") && e.name !== "node_modules")
    .map((e) => e.name)
    .slice(0, 60);
  const candidates = [...(entries.some((e) => e.type === "file" && e.name === CONFIG_FILE) ? [""] : []), ...folders];
  const found = await Promise.all(
    candidates.map(async (rootDir) => ({ rootDir, source: await remoteFile(octokit, fullName, branch, configPath(rootDir)) })),
  );
  const sitesFound = found.filter((f): f is { rootDir: string; source: string } => f.source !== null);
  if (sitesFound.length === 0) {
    throw new Error(`In ${fullName} fehlt ${CONFIG_FILE} auf dem Branch ${branch}, weder im Hauptordner noch in einem Ordner der ersten Ebene.`);
  }
  return sitesFound;
}

/* ---------- Git over HTTPS with the installation token ---------- */

function authArgs(token: string) {
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  // Header instead of a URL with credentials, so the token never lands in .git/config.
  return ["-c", "credential.helper=", "-c", `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basic}`];
}

export function cloneDir(siteId: string) {
  return path.join(DATA_DIR, "sites", siteId, "repo.git");
}

async function remoteGit(site: Pick<Site, "githubInstallationId" | "repoPath">, args: string[]) {
  if (!site.githubInstallationId) throw new Error("Diese Website ist mit keiner GitHub-Installation verknüpft.");
  const token = await installationToken(site.githubInstallationId);
  return git(site.repoPath, [...authArgs(token), ...args]);
}

/** Bare clone of the site's repository into the CMS data folder. */
export async function cloneRepo(site: Site) {
  if (!site.githubRepo || !site.githubInstallationId) throw new Error("GitHub-Repository fehlt.");
  const dir = site.repoPath;
  if (existsSync(path.join(dir, "HEAD"))) return;
  await rm(dir, { recursive: true, force: true });
  await mkdir(path.dirname(dir), { recursive: true });
  const token = await installationToken(site.githubInstallationId);
  await git(path.dirname(dir), [...authArgs(token), "clone", "--bare", "-q", `https://github.com/${site.githubRepo}.git`, dir]);
  await git(dir, ["config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*"]);
  await fetchRemote(site);
}

async function refExists(dir: string, ref: string) {
  try {
    await git(dir, ["rev-parse", "--verify", "--quiet", ref]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetches from GitHub and moves the local live branch to GitHub's state.
 * The draft branch is never overwritten; publishing merges it.
 */
export async function fetchRemote(site: Site) {
  await remoteGit(site, ["fetch", "-q", "--prune", "origin"]);
  const remoteLive = `refs/remotes/origin/${site.branch}`;
  if (await refExists(site.repoPath, remoteLive)) {
    await git(site.repoPath, ["update-ref", `refs/heads/${site.branch}`, remoteLive]);
  }
  // A draft pushed earlier (e.g. from another CMS instance) is picked up if we have none, but only if it
  // has a kern.config.yaml: an old draft from before the site was set up for kerncms would hide the config.
  const remoteDraft = `refs/remotes/origin/${remoteDraftBranch(site)}`;
  if (
    !(await refExists(site.repoPath, `refs/heads/${DRAFT_BRANCH}`)) &&
    (await refExists(site.repoPath, remoteDraft)) &&
    (await showFile(site.repoPath, remoteDraft, configPath(site.rootDir))) !== null
  ) {
    await git(site.repoPath, ["update-ref", `refs/heads/${DRAFT_BRANCH}`, remoteDraft]);
  }
  await db.update(sites).set({ lastSyncedAt: new Date() }).where(eq(sites.id, site.id));
}

export async function pushBranches(site: Site, branches: string[], opts: { force?: boolean } = {}) {
  const refspecs = branches.map((b) => `${opts.force ? "+" : ""}refs/heads/${b}:refs/heads/${b === DRAFT_BRANCH ? remoteDraftBranch(site) : b}`);
  await remoteGit(site, ["push", "-q", ...(branches.length > 1 ? ["--atomic"] : []), "origin", ...refspecs]);
}

/* ---------- Background sync ---------- */

const lastSync = ((globalThis as { __kernGhSync?: Map<string, number> }).__kernGhSync ??= new Map());
const pushTimers = ((globalThis as { __kernGhPush?: Map<string, NodeJS.Timeout> }).__kernGhPush ??= new Map());

/** Fetches at most once a minute per site, without blocking the request. */
export function syncSoon(site: Site) {
  if (site.source !== "github") return;
  const last = lastSync.get(site.id) ?? 0;
  if (Date.now() - last < 60_000) return;
  lastSync.set(site.id, Date.now());
  void withSiteLock(site.id, () => fetchRemote(site), { backup: false }).catch((error) => console.warn("[kern] GitHub-Abgleich fehlgeschlagen:", (error as Error).message));
}

/** Pushes kern/draft a few seconds after the last save, so GitHub has a backup of unpublished work. */
export function pushDraftSoon(siteId: string) {
  clearTimeout(pushTimers.get(siteId));
  pushTimers.set(
    siteId,
    setTimeout(async () => {
      pushTimers.delete(siteId);
      try {
        const [site] = await db.select().from(sites).where(eq(sites.id, siteId)).limit(1);
        if (site?.source === "github") await pushBranches(site, [DRAFT_BRANCH]);
      } catch (error) {
        console.warn("[kern] Entwurf konnte nicht zu GitHub übertragen werden:", (error as Error).message);
      }
    }, 5000),
  );
}

export function parseRemoteConfigName(source: string) {
  const raw = parse(source) as { site?: { id?: string; name?: string } } | null;
  return { id: raw?.site?.id ?? "", name: raw?.site?.name ?? "" };
}
