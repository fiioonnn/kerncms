"use server";

import { revalidatePath } from "next/cache";
import { can, mayChangeVersion } from "@/lib/permissions";
import { run } from "../action";
import { CONFIG_FILE, parseConfig } from "../config";
import { inspectLive, latestDeploy } from "../deploy";
import { changesBetween, git, log, restoreSnapshot, showFile, uncommittedFiles, withSiteLock, DRAFT_BRANCH } from "../git";
import { restartPreviewFor } from "../preview";
import { ForbiddenError, getWorkspace, type Workspace } from "../sites";

async function repository() {
  const ws = await getWorkspace("settings.repository");
  if (!can(ws, "history.restore") || !can(ws, "draft.clear") || !["owner", "admin"].includes(ws.role)) throw new ForbiddenError();
  return ws;
}

async function versions(ws: Workspace) {
  const { live, changes } = await inspectLive(ws.site, ws.dir);
  if (changes.length) throw new Error("Bitte übernehmen Sie zuerst die neuen Live-Änderungen in den Entwurf.");
  if ((await uncommittedFiles(ws.dir)).length) throw new Error("Bitte speichern Sie zuerst Ihre Änderungen.");
  const head = (await git(ws.dir, ["rev-parse", DRAFT_BRANCH])).trim();
  const entries = await log(ws.dir, { ref: live, firstParent: true, limit: 50 });
  return { head, live, entries: entries.map(({ sha, message, date, author }) => ({ sha, message, date, author })) };
}

export async function listVersions() {
  return run(async () => {
    const ws = await repository();
    return withSiteLock(ws.site.id, () => versions(ws), { backup: false });
  });
}

export async function restoreRepository(target: string, expectedHead: string, expectedLive: string) {
  return run(async () => {
    const ws = await repository();
    await withSiteLock(ws.site.id, async () => {
      if ((await latestDeploy(ws.site.id))?.status === "running") throw new Error("Die Veröffentlichung läuft noch.");
      const { head, live, entries } = await versions(ws);
      if (head !== expectedHead || live !== expectedLive || !/^[a-f0-9]{40}$/.test(target) || !entries.some(e => e.sha === target)) {
        throw new Error("Versionen geändert. Bitte laden Sie die Liste erneut.");
      }
      const changes = await changesBetween(ws.dir, head + ".." + target);
      if (!changes.length) throw new Error("Der Entwurf entspricht bereits dieser Version.");
      for (const { file, original } of changes) {
        if (!mayChangeVersion(ws, file, "history.restore") || (original && !mayChangeVersion(ws, original, "history.restore"))) throw new ForbiddenError();
      }
      const source = await showFile(ws.dir, target, CONFIG_FILE);
      if (!source || parseConfig(source).site.id !== ws.config.site.id) throw new Error("Diese Version enthält keine passende Website-Konfiguration.");
      await restoreSnapshot(ws.dir, target, head, { name: ws.user.name, email: ws.user.email });
    });
    await restartPreviewFor(ws.site.id).catch(console.error);
    revalidatePath("/", "layout");
    return true;
  });
}
