import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { mayReadSiteFile } from "@/lib/permissions";
import type { NextRequest } from "next/server";
import { safeJoin } from "@/server/content";
import { DRAFT_BRANCH, showFile, uncommittedFiles } from "@/server/git";
import { pendingComparison } from "@/server/pending-comparison";
import { getCommitDiff } from "@/server/queries";
import { getWorkspace } from "@/server/sites";

const SHA = /^[0-9a-f]{7,40}$/;

/**
 * Old and new text of one file, for the diff dialog.
 * - `?file=…&sha=…`              the change a commit made to the file
 * - `?file=…&compare=pending&site=…`  changed fields (live site vs. current worktree)
 * - `?file=…&compare=unsaved`    unsaved edits (worktree vs. last save)
 * - `?file=…&compare=live[&head=sha]`  live site vs. the draft (or a given commit)
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const file = params.get("file") ?? "";
  const sha = params.get("sha");
  const compare = params.get("compare");
  const head = params.get("head");
  if (!file) return Response.json({ error: "Datei fehlt." }, { status: 400 });

  const ws = await getWorkspace();
  if (!mayReadSiteFile(ws, file)) return Response.json({ error: "Kein Zugriff auf diese Datei." }, { status: 403 });
  let full: string;
  try {
    full = safeJoin(ws.dir, file);
  } catch {
    return Response.json({ error: "Ungültiger Pfad." }, { status: 400 });
  }
  const headers = { "Cache-Control": "no-store" };

  if (compare === "pending") {
    if (params.get("site") !== ws.site.id) return Response.json({ error: "Website gewechselt. Bitte lade die Seite neu." }, { status: 409, headers });
    try {
      return Response.json({ changes: await pendingComparison(ws, file) }, { headers });
    } catch {
      return Response.json({ error: "Für diese Änderung ist keine Vorschau verfügbar." }, { status: 422, headers });
    }
  }

  if (sha) {
    if (!SHA.test(sha)) return Response.json({ error: "Ungültige Version." }, { status: 400 });
    return Response.json(await getCommitDiff(sha, file), { headers });
  }
  if (compare === "unsaved") {
    const [files, root, actual] = await Promise.all([uncommittedFiles(ws.dir), realpath(ws.dir), realpath(full).catch(() => null)]);
    if (!files.includes(file) || (actual && path.relative(root, actual) !== file)) {
      return Response.json({ error: "Änderung nicht verfügbar." }, { status: 404 });
    }
    const [before, after] = await Promise.all([showFile(ws.dir, "HEAD", file), actual ? readFile(actual, "utf8").catch(() => null) : null]);
    return Response.json({ before: before ?? "", after: after ?? "" }, { headers });
  }
  if (compare === "live") {
    if (head && !SHA.test(head)) return Response.json({ error: "Ungültige Version." }, { status: 400 });
    const [before, after] = await Promise.all([showFile(ws.dir, ws.site.branch, file), showFile(ws.dir, head ?? DRAFT_BRANCH, file)]);
    return Response.json({ before: before ?? "", after: after ?? "" }, { headers });
  }
  return Response.json({ error: "Unbekannter Vergleich." }, { status: 400 });
}
