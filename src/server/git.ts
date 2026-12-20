import "server-only";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { mkdtemp, rm, lstat, mkdir, symlink } from "node:fs/promises";
import path from "node:path";
import type { Site } from "@/db/schema";

export const DRAFT_BRANCH = "kern/draft";
export const DATA_DIR = path.resolve(process.env.KERN_DATA_DIR ?? ".kern-data");

export class GitError extends Error {
  constructor(
    message: string,
    readonly stderr: string,
  ) {
    super(message);
  }
}

/**
 * Where `dir` sits inside its repository, e.g. "website-a/" for a site in a monorepo folder, "" at the
 * root (and in bare repositories). Git commands run in `dir` use it to stay inside the site's folder.
 */
const prefixes = ((globalThis as { __kernPrefixes?: Map<string, string> }).__kernPrefixes ??= new Map());

export async function repoPrefix(dir: string) {
  const known = prefixes.get(dir);
  if (known !== undefined) return known;
  const prefix = await new Promise<string | null>((resolve) =>
    execFile("git", ["rev-parse", "--show-prefix"], { cwd: dir }, (error, stdout) => resolve(error ? null : stdout.trim())),
  );
  // Not a checkout (yet): don't remember, the folder may be created in a moment.
  if (prefix === null) return "";
  prefixes.set(dir, prefix);
  return prefix;
}

/** A file's bytes at a ref (binary-safe, unlike showFile), or null if it is not there. Paths are relative to `dir`. */
export async function showBlob(dir: string, ref: string, file: string) {
  const prefix = await repoPrefix(dir);
  return new Promise<Buffer | null>((resolve) => {
    execFile("git", ["show", `${ref}:${prefix}${file}`], { cwd: dir, encoding: "buffer", maxBuffer: 8 * 1024 * 1024 }, (error, stdout) =>
      resolve(error ? null : stdout),
    );
  });
}

export function git(cwd: string, args: string[], opts: { input?: string; env?: Record<string, string> } = {}) {
  return new Promise<string>((resolve, reject) => {
    const child = execFile(
      "git",
      args,
      { cwd, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...opts.env } },
      (error, stdout, stderr) => {
        if (error) reject(new GitError(`git ${args[0]} fehlgeschlagen: ${stderr.trim() || error.message}`, stderr));
        else resolve(stdout);
      },
    );
    if (opts.input !== undefined) {
      child.stdin?.end(opts.input);
    }
  });
}

/** Binary-safe `git show`. */
export function gitShowBuffer(cwd: string, spec: string) {
  return new Promise<Buffer>((resolve, reject) => {
    execFile("git", ["show", spec], { cwd, encoding: "buffer", maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) reject(new GitError(`git show fehlgeschlagen: ${stderr.toString().trim()}`, stderr.toString()));
      else resolve(stdout);
    });
  });
}

/* ---------- Per-site lock: git operations on one site never overlap ---------- */

const locks = ((globalThis as { __kernLocks?: Map<string, Promise<unknown>> }).__kernLocks ??= new Map());

export function withSiteLock<T>(siteId: string, fn: () => Promise<T>, { backup = true } = {}): Promise<T> {
  const previous = locks.get(siteId) ?? Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(fn)
    .then((result: T) => {
      // GitHub sites: back up the draft branch shortly after every change.
      if (backup) void import("./github").then((m) => m.pushDraftSoon(siteId));
      return result;
    });
  locks.set(
    siteId,
    next.catch(() => {}),
  );
  return next;
}

/* ---------- Draft worktree ---------- */

/** Root of the site's draft checkout (the whole repository). */
export function worktreeDir(site: Pick<Site, "id">) {
  return path.join(DATA_DIR, "sites", site.id, "draft");
}

/** The site's own folder in the draft checkout: the checkout itself, or a top-level folder in a monorepo. */
export function siteDir(site: Pick<Site, "id" | "rootDir">) {
  return site.rootDir ? path.join(worktreeDir(site), site.rootDir) : worktreeDir(site);
}

export async function isGitRepo(dir: string) {
  try {
    const out = await git(dir, ["rev-parse", "--show-toplevel"]);
    return path.resolve(out.trim()) === path.resolve(dir);
  } catch {
    return false;
  }
}

export async function branchExists(repo: string, branch: string) {
  try {
    await git(repo, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]);
    return true;
  } catch {
    return false;
  }
}

const preparing = new Map<string, Promise<string>>();

/**
 * Makes sure the CMS has its own worktree on `kern/draft` and returns the site's folder in it
 * (see siteDir). Concurrent first calls share one preparation.
 */
export async function ensureWorktree(site: Site) {
  const dir = worktreeDir(site);
  if (!existsSync(path.join(dir, ".git"))) {
    let job = preparing.get(dir);
    if (!job) {
      job = prepareWorktree(site, dir).finally(() => preparing.delete(dir));
      preparing.set(dir, job);
    }
    await job;
  }
  const own = siteDir(site);
  if (!existsSync(own)) throw new Error(`Im Repository fehlt der Ordner ${site.rootDir}.`);
  return own;
}

async function prepareWorktree(site: Site, dir: string) {
  if (site.source === "github") await (await import("./github")).cloneRepo(site);

  await mkdir(path.dirname(dir), { recursive: true });
  await git(site.repoPath, ["worktree", "prune"]);
  if (!(await branchExists(site.repoPath, DRAFT_BRANCH))) {
    await git(site.repoPath, ["branch", DRAFT_BRANCH, site.branch]);
  }
  await git(site.repoPath, ["worktree", "add", "-q", dir, DRAFT_BRANCH]);
  if (site.source !== "github") await linkNodeModules(site.repoPath, dir);
  return dir;
}

/** The preview server needs the site's dependencies; share them instead of installing twice. */
export async function linkNodeModules(repo: string, dir: string) {
  const source = path.join(repo, "node_modules");
  const target = path.join(dir, "node_modules");
  // Only link to a real folder; a symlink here could point back at itself.
  try {
    if (!(await lstat(source)).isDirectory()) return false;
  } catch {
    return false;
  }
  try {
    await lstat(target);
    return true;
  } catch {
    await symlink(source, target, "dir");
    return true;
  }
}

export type Author = { name: string; email: string };

function authorEnv(author: Author): Record<string, string> {
  return {
    GIT_AUTHOR_NAME: author.name,
    GIT_AUTHOR_EMAIL: author.email,
    GIT_COMMITTER_NAME: "kerncms",
    GIT_COMMITTER_EMAIL: "cms@kerncms.local",
  };
}

/** Files changed in the worktree but not committed yet, relative to `dir` (only those inside it). */
export async function uncommittedFiles(dir: string) {
  const prefix = await repoPrefix(dir);
  // NUL separators preserve non-ASCII names, spaces and literal arrows. For
  // renames the destination comes first, then the original path without status.
  const out = await git(dir, ["status", "--porcelain", "-z", "-uall", ...(prefix ? ["--", "."] : [])]);
  const rows = out.split("\0");
  const files: string[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const row = rows[i];
    const file = row.slice(3);
    if (/[RC]/.test(row.slice(0, 2))) i++;
    if (file.startsWith(prefix) && file !== prefix + "node_modules") files.push(file.slice(prefix.length));
  }
  return files;
}

/** Commits the given files (or everything) on the draft branch. Returns the new commit or null if nothing changed. */
export async function commit(dir: string, message: string, author: Author, files?: string[]) {
  if (files && files.length === 0) return null;
  // node_modules is a symlink the CMS creates in the draft checkout; it must never be committed.
  // It is unstaged right after adding. (An ":(exclude)node_modules" pathspec makes git add fail
  // as soon as the site's .gitignore lists node_modules.)
  const paths = files ? files.filter((f) => f !== "node_modules" && !f.startsWith("node_modules/")) : ["."];
  if (paths.length === 0) return null;
  // A path that is neither on disk nor in the index (deletion already staged) would make git add fail.
  const indexed = files ? new Set((await git(dir, ["--literal-pathspecs", "ls-files", "-z", "--", ...paths])).split("\0").filter(Boolean)) : null;
  const addable = indexed ? paths.filter((p) => indexed.has(p) || existsSync(path.join(dir, p))) : paths;
  if (addable.length > 0) await git(dir, ["--literal-pathspecs", "add", "-A", "--", ...addable]);
  await git(dir, ["reset", "-q", "--", "node_modules"]).catch(() => {});
  const staged = await git(dir, ["diff", "--cached", "--name-only"]);
  if (!staged.trim()) return null;
  await git(dir, ["commit", "-q", "-m", message], { env: authorEnv(author) });
  return (await git(dir, ["rev-parse", "HEAD"])).trim();
}

/** Throws away uncommitted changes to the given files. */
export async function discard(dir: string, files: string[]) {
  if (files.length === 0) return;
  for (const file of files) {
    const tracked = await git(dir, ["--literal-pathspecs", "ls-files", "--", file]);
    if (tracked.trim()) await git(dir, ["--literal-pathspecs", "checkout", "HEAD", "--", file]);
    else await git(dir, ["--literal-pathspecs", "clean", "-fq", "--", file]);
  }
}

/** Files that differ between the live branch and the draft branch (committed), relative to `dir`. */
export async function draftChanges(dir: string, liveBranch: string) {
  return changesBetween(dir, `${liveBranch}...${DRAFT_BRANCH}`);
}

export async function changesBetween(dir: string, range: string) {
  const out = await git(dir, ["diff", "--name-status", "-z", "--relative", range, "--", "."]);
  const parts = out.split("\0");
  const changes: { status: "A" | "M" | "D" | "R"; file: string; original?: string }[] = [];
  for (let i = 0; i < parts.length - 1;) {
    const code = parts[i++][0];
    const original = code === "R" || code === "C" ? parts[i++] : undefined;
    const file = parts[i++];
    const status = code === "A" || code === "C" ? "A" : code === "R" || code === "D" ? code : "M";
    changes.push({ status, file, original });
  }
  return changes;
}

export async function unpublishedFiles(dir: string, liveBranch: string) {
  return (await draftChanges(dir, liveBranch)).map(({ status, file }) => ({ status, file }));
}

/** Brings changes developers pushed to the live branch into the draft. */
export async function syncDraftWithLive(dir: string, liveBranch: string, author: Author) {
  const behind = (await git(dir, ["rev-list", "--count", `${DRAFT_BRANCH}..${liveBranch}`])).trim();
  if (behind === "0") return false;
  try {
    await git(dir, ["merge", "--no-edit", "-q", liveBranch, "-m", `Live-Stand von ${liveBranch} übernommen`], {
      env: authorEnv(author),
    });
  } catch (error) {
    await git(dir, ["merge", "--abort"]).catch(() => {});
    throw error;
  }
  return true;
}

const followTimes = ((globalThis as { __kernFollow?: Map<string, number> }).__kernFollow ??= new Map());

/**
 * Brings developer commits on the live branch (config, components, styles) into the draft,
 * at most every 30 seconds. Skipped quietly when git cannot merge cleanly, e.g. because an
 * unsaved edit touches the same file; publishing merges it later anyway.
 */
export function followLiveSoon(siteId: string, dir: string, liveBranch: string, onMerged?: (files: string[]) => void) {
  if (Date.now() - (followTimes.get(siteId) ?? 0) < 30_000) return;
  followTimes.set(siteId, Date.now());
  void withSiteLock(siteId, async () => {
    const behind = (await git(dir, ["rev-list", "--count", `${DRAFT_BRANCH}..${liveBranch}`])).trim();
    if (behind === "0") return;
    // Pending drafts must review incoming changes before merging.
    if ((await uncommittedFiles(dir)).length || (await git(dir, ["rev-list", "-1", `${liveBranch}..${DRAFT_BRANCH}`])).trim()) return;
    // Dry run first: never start a merge that would conflict.
    try {
      await git(dir, ["merge-tree", "--write-tree", DRAFT_BRANCH, liveBranch]);
    } catch {
      return;
    }
    const before = (await git(dir, ["rev-parse", "HEAD"])).trim();
    // git itself refuses (and changes nothing) if an unsaved edit touches a file the merge changes.
    await git(dir, ["merge", "--no-edit", "-q", liveBranch, "-m", `Live-Stand von ${liveBranch} übernommen`], {
      env: authorEnv({ name: "kerncms", email: "cms@kerncms.local" }),
    });
    const files = (await git(dir, ["diff", "--name-only", "--relative", before, "HEAD"])).split("\n").filter(Boolean);
    onMerged?.(files);
  }).catch(() => {});
}

/**
 * Publishes the draft: merges kern/draft into the live branch.
 * Works whether or not the live branch is checked out in the developer's repo.
 */
export async function publishDraft(repo: string, liveBranch: string, message: string, author: Author, expectedLive: string) {
  if ((await git(repo, ["rev-parse", liveBranch])).trim() !== expectedLive) throw new Error("Live-Stand geändert. Bitte erneut prüfen.");
  const bare = (await git(repo, ["rev-parse", "--is-bare-repository"])).trim() === "true";
  const current = bare ? "" : (await git(repo, ["rev-parse", "--abbrev-ref", "HEAD"])).trim();
  if (current === liveBranch) {
    // The live branch is checked out: merge in place so the working tree stays in sync.
    await git(repo, ["merge", "--no-ff", "-q", DRAFT_BRANCH, "-m", message], { env: authorEnv(author) });
  } else {
    // Not checked out: build the merge commit without touching any working tree.
    const tree = (await git(repo, ["merge-tree", "--write-tree", expectedLive, DRAFT_BRANCH])).split("\n")[0].trim();
    const parents = ["-p", expectedLive, "-p", DRAFT_BRANCH];
    const sha = (await git(repo, ["commit-tree", tree, ...parents, "-m", message], { env: authorEnv(author) })).trim();
    await git(repo, ["update-ref", `refs/heads/${liveBranch}`, sha, expectedLive]);
  }
  return (await git(repo, ["rev-parse", liveBranch])).trim();
}

export type LogEntry = { sha: string; author: string; email: string; date: string; message: string; files: string[] };

/** Commits on `ref` (only those touching `dir` when it is a monorepo folder), file paths relative to `dir`. */
export async function log(dir: string, opts: { ref?: string; file?: string; limit?: number; skip?: number; firstParent?: boolean } = {}) {
  const prefix = await repoPrefix(dir);
  const args = [
    "--literal-pathspecs", "log",
    "--relative",
    ...(opts.firstParent ? ["--first-parent"] : []),
    opts.ref ?? "HEAD",
    `--max-count=${opts.limit ?? 50}`,
    `--skip=${opts.skip ?? 0}`,
    "--name-only",
    "--format=%x1e%H%x1f%an%x1f%ae%x1f%aI%x1f%s",
  ];
  if (opts.file) args.push("--follow", "--", opts.file);
  else if (prefix) args.push("--", ".");
  const out = await git(dir, args);
  return out
    .split("\x1e")
    .filter((chunk) => chunk.trim())
    .map((chunk): LogEntry => {
      const [head, ...rest] = chunk.split("\n");
      const [sha, author, email, date, message] = head.split("\x1f");
      return { sha, author, email, date, message, files: rest.filter(Boolean) };
    });
}

/** A file's text at a ref, or null. `file` is relative to `dir` (its monorepo folder, if any). */
export async function showFile(dir: string, ref: string, file: string) {
  try {
    return await git(dir, ["show", `${ref}:${await repoPrefix(dir)}${file}`]);
  } catch {
    return null;
  }
}

/**
 * Replaces the draft with the live branch, keeping the old draft as `kern/draft-backup-<time>`.
 * For a draft that has drifted away from the site, e.g. one left over from before the site used kerncms.
 */
export async function resetDraftToLive(site: Site) {
  const repo = site.repoPath;
  let backup: string | null = null;
  if (await branchExists(repo, DRAFT_BRANCH)) {
    backup = `${DRAFT_BRANCH}-backup-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
    await git(repo, ["branch", "-f", backup, DRAFT_BRANCH]);
  }
  const dir = worktreeDir(site);
  if (existsSync(path.join(dir, ".git"))) await git(dir, ["reset", "--hard", "-q", site.branch]);
  else await git(repo, ["branch", "-f", DRAFT_BRANCH, site.branch]);
  return backup;
}


// Build a new draft commit in an isolated index. Never rewind a shared branch.
export async function restoreSnapshot(dir: string, target: string, head: string, author: Author) {
  if ((await git(dir, ["symbolic-ref", "--short", "HEAD"])).trim() !== DRAFT_BRANCH ||
      (await git(dir, ["rev-parse", "HEAD"])).trim() !== head ||
      (await uncommittedFiles(dir)).length) {
    throw new Error("Der Entwurf wurde geändert. Bitte speichern Sie und laden Sie die Versionen erneut.");
  }
  const temp = await mkdtemp(path.join(tmpdir(), "kern-restore-"));
  const env = { GIT_INDEX_FILE: path.join(temp, "index") };
  try {
    await git(dir, ["read-tree", head], { env });
    await git(dir, ["restore", "--staged", "--source=" + target, "--", "."], { env });
    const tree = (await git(dir, ["write-tree"], { env })).trim();
    const sha = (await git(dir, ["commit-tree", tree, "-p", head, "-m", "Version " + target.slice(0, 7) + " wiederhergestellt"], { env: authorEnv(author) })).trim();
    await git(dir, ["merge", "--ff-only", "--no-overwrite-ignore", sha], { env: authorEnv(author) });
    return sha;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
