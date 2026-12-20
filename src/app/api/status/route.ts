import { and, eq, sql } from "drizzle-orm";
import { mayReadSiteFile } from "@/lib/permissions";
import { db } from "@/db";
import { approvals, formSubmissions, memberships, notifications } from "@/db/schema";
import { latestDeploy } from "@/server/deploy";
import { uncommittedFiles, unpublishedFiles } from "@/server/git";
import { visibleTo } from "@/server/notifications";
import { getPreview, previewSeen } from "@/server/preview";
import { getSiteContext, getWorkspace } from "@/server/sites";

/** Polled by the topbar and the editor: deploy progress, preview server, pending changes, unread notifications, nav badges. */
export async function GET(request: Request) {
  const ws = await getWorkspace();
  // Sent by open editor tabs (see usePreview): the preview stops once the last one leaves.
  const editorClient = request.headers.get("x-kern-editor");
  if (editorClient && /^[\w-]{8,64}$/.test(editorClient)) previewSeen(ws.site.id, editorClient);
  const [deploy, unsaved, unpublished, [unread], formCounts, [approvalsOpen]] = await Promise.all([
    latestDeploy(ws.site.id),
    uncommittedFiles(ws.dir),
    unpublishedFiles(ws.dir, ws.site.branch),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(visibleTo(ws.site.id, ws.user.id, ws.permissions), sql`not (${notifications.readBy} ? ${ws.user.id})`)),
    ws.permissions.includes("forms.read") ? db
      .select({ form: formSubmissions.form, count: sql<number>`count(*)::int` })
      .from(formSubmissions)
      .where(and(eq(formSubmissions.siteId, ws.site.id), eq(formSubmissions.read, false), eq(formSubmissions.archived, false), eq(formSubmissions.spam, false))).groupBy(formSubmissions.form) : [],
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(approvals)
      .where(and(eq(approvals.siteId, ws.site.id), eq(approvals.status, "open"))),
  ]);
  return Response.json(
    {
      deploy: deploy && {
        id: deploy.id,
        status: deploy.status,
        message: deploy.message,
        steps: deploy.steps,
        createdAt: deploy.createdAt.toISOString(),
        finishedAt: deploy.finishedAt?.toISOString() ?? null,
      },
      // Polling from the editor keeps the preview server alive (see the idle stop in preview.ts).
      preview: getPreview(ws.site.id, { touch: new URL(request.headers.get("referer") ?? "http://x/").pathname.startsWith("/editor") }),
      unsaved: unsaved.filter(file => mayReadSiteFile(ws, file)),
      unpublished: unpublished.filter(item => mayReadSiteFile(ws, item.file)),
      unread: unread?.count ?? 0,
      formsUnread: formCounts.reduce((sum, row) => sum + row.count, 0),
      unreadByForm: Object.fromEntries(formCounts.map(({ form, count }) => [form, count])),
      approvalsOpen: approvalsOpen?.count ?? 0,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** A focused CMS tab reports presence for its own site, at most one write per minute. */
export async function POST(request: Request) {
  const { site, user } = await getSiteContext();
  if (request.headers.get("x-kern-site") !== site.id) return new Response(null, { status: 409 });
  await db.update(memberships).set({ lastActiveAt: new Date() }).where(and(
    eq(memberships.siteId, site.id), eq(memberships.userId, user.id),
    sql`(${memberships.lastActiveAt} is null or ${memberships.lastActiveAt} < now() - interval '55 seconds')`,
  ));
  return new Response(null, { status: 204 });
}
