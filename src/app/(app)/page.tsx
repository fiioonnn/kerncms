import Link from "next/link";
import { BadgeCheck, ChevronRight, GitCommitHorizontal, Inbox, LayoutDashboard, Plus } from "lucide-react";
import { NewPageDialog } from "@/components/actions/create-dialogs";
import { NamedIcon } from "@/components/collections/lucide-icon";
import { TopbarTitle } from "@/components/layout/topbar-slot";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardContent, CardHeader, PageHeader } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/empty-state";
import { formatWhen, numberFormat } from "@/lib/admin-format";
import { collectionColors } from "@/lib/collection-appearance";
import { cn } from "@/lib/utils";
import { getDashboard } from "@/server/queries";
import { VisitorDetails, VisitorOverview } from "./analytics/analytics-view";
import { Suspense } from "react";
import { GoogleCards, GoogleSummary } from "./analytics/google-cards";
import { PendingCard } from "./_dashboard/pending-card";

// No title: a template does not apply to its own segment, so the layout's default names it.

function greeting(hour: number) {
  if (hour < 11) return "Guten Morgen";
  if (hour < 18) return "Guten Tag";
  return "Guten Abend";
}

function periodOf(days: unknown) {
  if (days === "today" || days === "24h") return days;
  if (days === "30" || days === "90") return Number(days);
  return 7;
}

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const { days, google } = await searchParams;
  const period = periodOf(days);
  const data = await getDashboard(period);
  const canManage = data.permissions.includes("settings.analytics");
  const collections = data.permissions.includes("entries.create") ? data.collections : [];
  const canCreate = collections.length > 0 || data.permissions.includes("pages.create");
  const firstName = data.user.name.split(" ")[0];
  const pageTitles = new Map(data.pages.map((p) => [p.path, p.title]));

  return (
    <PageContainer>
      <TopbarTitle>
        <div aria-current="page" className="flex min-w-0 items-center gap-1.5 text-sm font-semibold tracking-tight @sm/trail:gap-2.5 @sm/trail:text-base">
          <LayoutDashboard aria-hidden="true" className="size-[18px] shrink-0 text-muted" strokeWidth={1.75} />
          <span className="truncate">Übersicht</span>
        </div>
      </TopbarTitle>
      <PageHeader
        title={`${greeting(new Date().getHours())}, ${firstName}`}
        description={`Was sich auf ${data.site.name} zuletzt getan hat.`}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(300px,32%)] lg:gap-6">
        {data.analytics && <VisitorOverview a={data.analytics} enabled={data.site.analyticsEnabled} canManage={canManage} />}

        <div className={cn("flex min-w-0 flex-col gap-5 lg:col-start-2 lg:row-span-2", !data.analytics && "lg:row-start-1")}>
          {data.analytics && (
            <Suspense fallback={<Card className="p-5 text-sm text-muted">Google-Messwerte werden geladen…</Card>}>
              <GoogleSummary days={period} refresh={google === "1"} />
            </Suspense>
          )}
          {canCreate && (
            <Card>
              <CardHeader title="Schnell anlegen" />
              <CardContent className="flex max-h-72 flex-col gap-1 overflow-y-auto px-3 pt-3 pb-3">
                {collections.length === 0 && <NewPageDialog />}
                {collections.map((c) => (
                  <Link
                    key={c.key}
                    href={`/collections/${c.key}/new`}
                    className="flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] font-medium transition-colors hover:bg-subtle"
                  >
                    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", collectionColors[c.color as keyof typeof collectionColors])}>
                      <NamedIcon name={c.icon} className="size-5" strokeWidth={1.75} />
                    </span>
                    <span className="flex-1 truncate">{c.singular}</span>
                    <Plus className="size-5 shrink-0 text-muted" />
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}
          <Card className="flex flex-col gap-1 p-3">
            {data.permissions.includes("forms.read") && <StatLink href="/forms" icon={Inbox} value={data.unreadForms} label={data.unreadForms === 1 ? "Ungelesene Nachricht" : "Ungelesene Nachrichten"} />}
            <StatLink href="/approvals" icon={BadgeCheck} value={data.openApprovals} label={data.openApprovals === 1 ? "Offene Freigabe" : "Offene Freigaben"} />
          </Card>
          <PendingCard initialCount={data.pendingChanges} />
        </div>

        <Card className="min-w-0 lg:col-start-1">
          <CardHeader
            title="Letzte Aktivität"
            description="Gespeicherte Änderungen im Entwurf"
            action={
              <Link href="/website?tab=history" className="text-sm font-medium text-accent hover:underline">
                Ganzer Verlauf
              </Link>
            }
          />
          <CardContent className="flex flex-col gap-1 px-4">
            {data.recent.length === 0 ? (
              <EmptyState icon={GitCommitHorizontal} title="Noch keine Änderungen" description="Sobald jemand speichert, erscheint es hier." className="py-10" />
            ) : (
              data.recent.slice(0, 5).map((item) => (
                <div key={item.sha} className="flex items-center gap-4 rounded-xl px-3 py-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-subtle text-muted">
                    <GitCommitHorizontal className="size-4" strokeWidth={1.75} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[15px] font-medium">{item.message}</span>
                    <span className="text-sm text-muted">
                      {item.author} · {formatWhen(item.date)}
                    </span>
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>


      </div>

      {data.analytics && <VisitorDetails a={data.analytics} titles={pageTitles} canManage={canManage} />}
      {data.analytics && google === "1" && <GoogleCards />}
    </PageContainer>
  );
}

function StatLink({ href, icon: Icon, value, label }: { href: string; icon: typeof Inbox; value: number; label: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-xl px-3 py-3 text-[15px] hover:bg-subtle">
      <Icon className="size-5 shrink-0 text-muted" strokeWidth={1.75} />
      <span className="flex-1">{label}</span>
      <span className={cn("rounded-lg px-2 text-sm font-medium tabular-nums", value > 0 ? "bg-accent-soft text-accent" : "text-muted")}>
        {numberFormat.format(value)}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted" />
    </Link>
  );
}
