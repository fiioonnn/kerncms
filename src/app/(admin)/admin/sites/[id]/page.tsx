import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, Puzzle } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Avatar, Badge, Card, CardContent, CardHeader, PageHeader } from "@/components/ui/display";
import { formatDate, formatWhen } from "@/lib/admin-format";
import { adminSite } from "@/server/admin-site";
import { DeployBadge, OpenSiteButton, SiteSource } from "../../_components/shared";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const data = await adminSite((await params).id);
  return { title: data?.site.name ?? "Website" };
}

export default async function AdminSitePage({ params }: Props) {
  const data = await adminSite((await params).id);
  if (!data) notFound();
  const { site, members, roles, deploy, plugins } = data;
  const live = site.liveUrl && /^https?:\/\//i.test(site.liveUrl) ? site.liveUrl : null;
  return (
    <PageContainer>
      <Link href="/admin/sites" className="mb-4 inline-flex items-center gap-2 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-4" />Websites
      </Link>
      <PageHeader title={site.name} actions={<OpenSiteButton siteId={site.id} variant="primary" size="md" />} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,32%)]">
        <div className="grid min-w-0 gap-5">
          <Card>
            <CardHeader title="Website-Details" />
            <CardContent>
              <dl className="grid gap-5 text-[15px] [overflow-wrap:anywhere] sm:grid-cols-2 [&_dt]:mb-1 [&_dt]:text-sm [&_dt]:text-muted">
                <div><dt>Kunde</dt><dd>{site.customerId ? <Link className="hover:text-accent" href={`/admin/customers/${site.customerId}`}>{site.customer}</Link> : "Nicht zugeordnet"}</dd></div>
                <div><dt>Live-Adresse</dt><dd>{live ? <a href={live} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">{live} <ExternalLink className="inline size-4" /></a> : "Keine Live-Adresse"}</dd></div>
                <div><dt>Quelle</dt><dd><SiteSource source={site.source} githubRepo={site.githubRepo} repoPath={site.repoPath} />{site.rootDir && <p>{site.rootDir}</p>}</dd></div>
                <div><dt>Live-Branch</dt><dd>{site.branch}</dd></div>
                <div><dt>Letzte Veröffentlichung</dt><dd><DeployBadge deploy={deploy} /></dd></div>
                <div><dt>Freigabe erforderlich</dt><dd>{site.requireApproval ? "Ja" : "Nein"}</dd></div>
                <div><dt>Verbunden am</dt><dd>{formatDate(site.createdAt)}</dd></div>
                {site.source === "github" && <div><dt>Letzter Abgleich</dt><dd>{formatWhen(site.lastSyncedAt) || "Noch nie"}</dd></div>}
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader title="Mitglieder" action={<Badge>{members.length}</Badge>} />
            <CardContent className="divide-y divide-border">
              {!members.length && <p className="text-sm text-muted">Keine Mitglieder.</p>}
              {members.map(member => (
                <div key={member.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <Avatar name={member.name} />
                  <div className="min-w-0 flex-1 basis-44 [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {member.name}<Badge tone="accent">{member.label}</Badge>
                      {member.disabled && <Badge tone="danger">Gesperrt</Badge>}
                    </div>
                    <p className="text-sm text-muted">{member.email}</p>
                  </div>
                  <span className="text-sm text-muted">{member.lastActiveAt ? "Aktiv " + formatWhen(member.lastActiveAt) : "Noch nie aktiv"}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
        <div className="grid min-w-0 gap-5">
          <Card>
            <CardHeader title="Rollen" description="Mitglieder je Rolle" />
            <CardContent className="grid gap-3">
              {roles.map(role => <div key={role.id} className="flex items-center justify-between gap-2 [overflow-wrap:anywhere]">{role.name}<Badge>{role.count}</Badge></div>)}
            </CardContent>
          </Card>
          {plugins && <Card>
            <CardHeader title="Installierte Plugins" />
            <CardContent className="grid gap-3">
              {!plugins.length && <p className="text-sm text-muted">Keine Plugins installiert.</p>}
              {plugins.map(plugin => <div key={plugin.id} className="flex items-center gap-2">
                <Puzzle className="size-4 text-accent" />{plugin.name}<span className="ml-auto text-sm text-muted">v{plugin.version}</span>
              </div>)}
            </CardContent>
          </Card>}
        </div>
      </div>
    </PageContainer>
  );
}
