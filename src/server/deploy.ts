import "server-only";
import { spawn } from "node:child_process";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { deploys, type DeployStep, type Site } from "@/db/schema";
import type { KernConfig } from "@/lib/kern-types";
import { releaseCleanup } from "./storage";
import { changesBetween, commit, DRAFT_BRANCH, git, linkNodeModules, publishDraft, syncDraftWithLive, uncommittedFiles, unpublishedFiles, withSiteLock, type Author } from "./git";
import { notify } from "./notifications";

const LOCAL_STEPS = ["Änderungen sichern", "Live-Stand abgleichen", "Veröffentlichen", "Website bauen"];
const GITHUB_STEPS = ["Änderungen sichern", "Mit GitHub abgleichen", "Veröffentlichen", "Zu GitHub übertragen"];

function runBuild(command: string, cwd: string) {
  return new Promise<string>((resolve, reject) => {
    const proc = spawn(command, { cwd, shell: true, env: { ...process.env, KERN_PREVIEW: "" } });
    let out = "";
    const collect = (d: Buffer) => {
      out += d.toString().replace(/\x1b\[[0-9;]*m/g, "");
      if (out.length > 20_000) out = out.slice(-20_000);
    };
    proc.stdout.on("data", collect);
    proc.stderr.on("data", collect);
    proc.on("error", reject);
    proc.on("exit", (code) => (code === 0 ? resolve(out) : reject(Object.assign(new Error(`Build fehlgeschlagen (Code ${code}).`), { log: out }))));
  });
}

export async function latestDeploy(siteId: string) {
  const [row] = await db.select().from(deploys).where(eq(deploys.siteId, siteId)).orderBy(desc(deploys.createdAt)).limit(1);
  return row ?? null;
}

export async function hasPublishableChanges(dir: string, site: Site) {
  const [unsaved, unpublished] = await Promise.all([uncommittedFiles(dir), unpublishedFiles(dir, site.branch)]);
  return unsaved.length + unpublished.length > 0;
}

export async function remoteDraftTip(site: Site, dir: string) {
  if (site.source !== "github") return "";
  const { remoteDraftBranch } = await import("./github");
  const ref = "refs/remotes/origin/" + remoteDraftBranch(site);
  return (await git(dir, ["for-each-ref", "--format=%(objectname)", ref])).trim();
}

export async function inspectLive(site: Site, dir: string) {
  if (site.source === "github") {
    await (await import("./github")).fetchRemote(site);
    await git(dir, ["rev-parse", "--verify", `refs/remotes/origin/${site.branch}`]);
  }
  const live = (await git(dir, ["rev-parse", `refs/heads/${site.branch}`])).trim();
  const remote = await remoteDraftTip(site, dir);
  const draft = remote && (await git(dir, ["rev-list", "-1", remote, "--not", DRAFT_BRANCH, live])).trim() ? remote : "";
  const changes = (await changesBetween(dir, DRAFT_BRANCH + "..." + live)).map(c => ({ ...c, ref: live, source: "Live" }));
  if (draft) {
    const incoming = await changesBetween(dir, DRAFT_BRANCH + "..." + draft);
    changes.push(...incoming.map(c => ({ ...c, ref: draft, source: "GitHub-Entwurf" })));
  }
  return { live, draft, changes, revision: draft ? live + ":" + draft : live };
}

/** Starts publishing in the background and returns the deploy id right away. */
export async function startPublish(site: Site, dir: string, config: KernConfig, author: Author & { id: string }, message: string, reviewedLive?: string, retryId?: string) {
  const running = await latestDeploy(site.id);
  if (running?.status === "running") throw new Error("Es wird gerade schon veröffentlicht.");
  const { live, draft, changes, revision } = await withSiteLock(site.id, () => inspectLive(site, dir), { backup: false });
  if ((reviewedLive || changes.length) && reviewedLive !== revision) {
    throw new Error("Der Live-Stand hat sich geändert. Bitte prüfen Sie die Änderungen vor der Veröffentlichung erneut.");
  }
  const retry = retryId && running?.id === retryId && running.status === "failed";
  if (retryId && !retry) throw new Error("Dieser Versuch ist nicht mehr aktuell.");
  if (!retry && !(await hasPublishableChanges(dir, site))) throw new Error("Es gibt keine Änderungen zum Veröffentlichen.");

  const github = site.source === "github";
  const steps: DeployStep[] = (github ? GITHUB_STEPS : LOCAL_STEPS).map((label) => ({ label, status: "pending" }));
  const [deploy] = await db
    .insert(deploys)
    .values({ siteId: site.id, userId: author.id, message, steps })
    .returning();

  const setStep = async (index: number, status: DeployStep["status"], logText?: string) => {
    steps[index] = { ...steps[index], status, ...(logText ? { log: logText.slice(-4000) } : {}) };
    await db.update(deploys).set({ steps: [...steps] }).where(eq(deploys.id, deploy.id));
  };

  void withSiteLock(site.id, async () => {
    let current = 0;
    try {
      await setStep(0, "running");
      await commit(dir, "Vor dem Veröffentlichen gespeichert", author);
      await setStep(0, "done");

      current = 1;
      await setStep(1, "running");
      if (draft) await syncDraftWithLive(dir, draft, author);
      await syncDraftWithLive(dir, live, author);
      await setStep(1, "done");

      current = 2;
      await setStep(2, "running");
      const sha = (await git(dir, ["rev-parse", DRAFT_BRANCH])).trim() === live
        ? live
        : await publishDraft(site.repoPath, site.branch, message, author, live);
      // Keep the draft exactly on the live commit so nothing shows as unpublished.
      await git(dir, ["merge", "--ff-only", "-q", site.branch]);
      await db.update(deploys).set({ commit: sha }).where(eq(deploys.id, deploy.id));
      await setStep(2, "done");

      current = 3;
      await setStep(3, "running");
      if (github) {
        // The hosting (Vercel, Netlify, Cloudflare …) builds from the live branch.
        await (await import("./github")).pushBranches(site, [site.branch, DRAFT_BRANCH]);
        await setStep(3, "done", `${site.branch} und ${DRAFT_BRANCH} nach ${site.githubRepo} übertragen.`);
      } else {
        await linkNodeModules(site.repoPath, dir);
        const buildLog = await runBuild(config.build.command, dir);
        await setStep(3, "done", buildLog);
      }

      await db.update(deploys).set({ status: "done", finishedAt: new Date() }).where(eq(deploys.id, deploy.id));
      await releaseCleanup(site.id);
      await notify(site.id, null, "deploy", `${author.name} hat „${message}“ veröffentlicht`, "/website?tab=history");
    } catch (error) {
      const err = error as Error & { log?: string };
      if (github && current === 3) {
        await (await import("./github")).fetchRemote(site).catch(() => {});
        if (/non-fast-forward|rejected|fetch first/i.test(err.message)) {
          err.message = "GitHub hat neue Änderungen. Bitte erneut versuchen und die Änderungen prüfen.";
        }
      }
      await setStep(current, "failed", err.log ?? err.message);
      await db.update(deploys).set({ status: "failed", finishedAt: new Date() }).where(eq(deploys.id, deploy.id));
      await notify(site.id, author.id, "deploy", `Veröffentlichen fehlgeschlagen: ${err.message}`, "/website?tab=history");
    }
  });

  return deploy.id;
}

export { DRAFT_BRANCH };
