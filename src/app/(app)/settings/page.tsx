import Link from "next/link";
import { redirect } from "next/navigation";
import { Puzzle, UserRound, ArrowRight, ChevronRight, Settings, Settings2, Users, Inbox, Signpost, HardDrive, CodeXml, Braces, TriangleAlert, FolderGit2, GitBranch, GitMerge, History } from "lucide-react";
import { can } from "@/lib/permissions";
import { ProfileView } from "../profile/profile-view";
import { TeamSection } from "../team/team-section";
import { SettingsActions, SettingsLayout } from "./settings-actions";
import { isAdvanced, settingsHref, sectionLabels, settingsSections, type Section } from "./sections";
import { PageContainer } from "@/components/layout/page-container";
import { buttonStyles } from "@/components/ui/button";
import { TopbarTitle } from "@/components/layout/topbar-slot";
import { cn } from "@/lib/utils";
import { canLeaveSite, getProfile, getSettings } from "@/server/queries";
import { getSiteContext } from "@/server/sites";
import { headers } from "next/headers";
import { DangerZone } from "./danger-zone";
import { EmbedSettings } from "./embed";
import { FormsSettings } from "./forms";
import { MediaStorageSettings } from "./media-storage";
import { PluginStore } from "./plugin-store";
import { pluginCatalog } from "@/server/plugin-catalog";
import { installedPlugins } from "@/server/plugins";
import { GeneralSettings } from "./general";
import { RepositoryRestore } from "./repository-restore";
import { Redirects } from "./redirects";
import { Schema } from "./schema";
import { SettingsRow, SettingsSection } from "./settings-ui";

export const metadata = { title: "Einstellungen" };

const icons = {
  plugins: Puzzle, profile: UserRound, general: Settings2, team: Users, forms: Inbox, redirects: Signpost,
  media: HardDrive, embed: CodeXml, schema: Braces, repository: FolderGit2, danger: TriangleAlert,
};

function SettingsTrail({ active }: { active?: Section }) {
  const icon = <Settings className="size-[18px] shrink-0" strokeWidth={1.75} />;
  return (
    <TopbarTitle>
      <nav aria-label="Einstellungspfad" className="flex min-w-0 items-center gap-1.5 text-sm text-muted @sm/trail:gap-2.5 @sm/trail:text-base">
        {active ? (
          <>
            <Link href="/settings" aria-label="Einstellungen" className="flex min-w-0 items-center gap-2 rounded hover:text-foreground focus-visible:outline-accent">
              {icon}
              <span className="hidden truncate @min-[23rem]/trail:block">Einstellungen</span>
            </Link>
            <ChevronRight className="size-3.5 shrink-0" />
          </>
        ) : icon}
        <h1 aria-current="page" className="truncate font-semibold tracking-tight text-foreground">{active ? sectionLabels[active] : "Einstellungen"}</h1>
      </nav>
    </TopbarTitle>
  );
}

const descriptions: Record<Section, string> = {
  plugins: "Erweiterungen installieren und verwalten",
  profile: "Name, E-Mail und Anmeldungen",
  general: "Website, Freigaben und Statistik",
  team: "Mitglieder, Rollen und Rechte",
  forms: "Empfänger und Antwortvorlagen",
  redirects: "Alte und neue URLs",
  media: "Speicherort für Dateien",
  embed: "Domains und Schlüssel",
  schema: "Inhaltstypen und Felder",
  repository: "GitHub und Branches",
  danger: "Zurücksetzen und Löschen",
};

function SettingsGrid({ visible }: { visible: Section[] }) {
  return (
    <div className="@container">
      <div className="grid gap-4 @min-[40rem]:grid-cols-2">
        {visible.map(id => {
          const Icon = icons[id];
          return (
            <Link key={id} href={settingsHref(id)} className="group flex min-w-0 items-center gap-4 rounded-2xl border border-border bg-surface p-5 shadow-card transition-shadow hover:shadow-popover focus-visible:outline-accent">
              <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl", id === "danger" ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent")}>
                <Icon className="size-6" strokeWidth={1.75} />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-lg font-semibold tracking-tight">{sectionLabels[id]}</span>
                <span className="text-sm text-muted">{descriptions[id]}</span>
              </span>
              <ChevronRight className="ml-auto size-4 shrink-0 text-muted group-hover:text-foreground" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function GithubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={className} fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

function BranchChip({ name, tone }: { name: string; tone: "draft" | "live" }) {
  return (
    <span
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-lg border px-3 font-mono text-sm font-medium",
        tone === "live" ? "border-success/30 bg-success-soft text-success" : "border-warning/30 bg-warning-soft text-warning",
      )}
    >
      <GitBranch className="size-4" strokeWidth={2} />
      {name}
    </span>
  );
}

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const [ctx, { tab }] = await Promise.all([getSiteContext(), searchParams]);
  const visible = settingsSections(ctx);
  if (tab === "advanced") {
    const first = visible.find(isAdvanced);
    redirect(first ? settingsHref(first) : "/settings");
  }
  const active = visible.find(id => id === tab);
  if (tab && !active) redirect("/settings");

  return (
    <PageContainer className="settings-page">
      <SettingsTrail active={active} />
      {active === "team" ? <TeamSection /> : active === "plugins" ? <SettingsContent active="plugins" /> : (
        <SettingsLayout>
          {active ? (
            <div id={active} className="scroll-mt-24"><SettingsContent active={active} /></div>
          ) : <SettingsGrid visible={visible} />}
        </SettingsLayout>
      )}
    </PageContainer>
  );
}

async function SettingsContent({ active }: { active: Exclude<Section, "team"> }) {
  const ctx = await getSiteContext();
  if (active === "profile") {
    const profile = await getProfile();
    return <ProfileView membership={await canLeaveSite() ? <DangerZone siteName={ctx.site.name} canDiscard={false} platformAdmin={false} canLeave /> : null} passkeys={profile.passkeys} user={profile.user} sessions={profile.sessions} apps={profile.apps} />;
  }
  if (active === "plugins") {
    const installed = new Map(installedPlugins(ctx.site.id).map(item => [item.id,item]));
    return <PluginStore siteId={ctx.site.id} siteName={ctx.site.name} items={pluginCatalog().map(p => installed.get(p.id) ?? p).map(({ endpoint, logo, screenshots, id, name, description, version, permissions }) => ({
      endpoint, logo, cover: screenshots?.[0], id, name, description, version, permissions, installed: installed.has(id),
    }))} />;
  }
  if (active === "danger") {
    return <DangerZone siteName={ctx.site.name} canDiscard={can(ctx, "draft.clear")} platformAdmin={ctx.user.isAdmin} canLeave={false} />;
  }
  const settings = await getSettings(active);
  const { site, config } = settings;
  const github =
    ctx.site.source === "github" && ctx.site.githubRepo ? (ctx.site.rootDir ? `${ctx.site.githubRepo}/${ctx.site.rootDir}` : ctx.site.githubRepo) : null;
  // Sites in a monorepo folder have their own draft branch on GitHub.
  const draftBranch = ctx.site.rootDir ? `kern/sites/${ctx.site.rootDir}/draft` : "kern/draft";

  return (
    <>
      {active === "general" && (
        <GeneralSettings
          permissions={ctx.permissions}
          initial={{
            name: site.name,
            liveUrl: site.liveUrl ?? "",
            requireApproval: site.requireApproval,
            analyticsEnabled: site.analyticsEnabled,
            analyticsPersonal: site.analyticsPersonal,
          }}
        />
      )}

      {active === "redirects" && <Redirects initial={settings.redirects} file={config.redirects} canEdit />}

      {active === "media" && settings.media && <MediaStorageSettings info={settings.media} canEdit={can(ctx, "storage.settings")} canMove={can(ctx, "storage.move")} />}

      {active === "forms" && settings.formSettings && (
        <FormsSettings forms={config.forms} settings={settings.formSettings} sender={settings.sender} siteName={site.name} canEdit />
      )}

      {active === "embed" && settings.connection && (
        <EmbedSettings
          publicKey={site.publicKey}
          connection={settings.connection}
          allowedOrigins={site.allowedOrigins}
          liveUrl={site.liveUrl}
          cmsUrl={process.env.KERN_PUBLIC_URL ?? `${(await headers()).get("x-forwarded-proto") ?? "http"}://${(await headers()).get("host")}`}
          canEdit
        />
      )}

      {active === "schema" && <Schema config={config} source={settings.configSource} file={settings.configFile} />}

      {active === "repository" && (
        <div className="flex flex-col gap-6">
          <SettingsSection
            title="Git-Repository"

            action={
              github ? (
                <a href={`https://github.com/${ctx.site.githubRepo}${ctx.site.rootDir ? `/tree/${ctx.site.branch}/${ctx.site.rootDir}` : ""}`} target="_blank" rel="noreferrer" className={buttonStyles({ variant: "secondary", size: "sm" })}>
                  <GithubMark className="size-4" />
                  Auf GitHub öffnen
                </a>
              ) : null
            }
          >
            <SettingsRow
              id="source" icon={FolderGit2}
              label={github ? "GitHub-Repository" : "Lokaler Ordner"}
              description={github ? "Enthält den Quellcode und die Inhalte der Website." : "Nur in der Entwicklung: kerncms arbeitet direkt in diesem Ordner."}
            >
              <code className="block truncate rounded-xl border border-border bg-subtle/60 px-4 py-3 font-mono text-[15px]">{github ?? site.repoPath}</code>
            </SettingsRow>
            <SettingsRow id="branches" icon={GitMerge} label="Branches" >
              <div className="flex flex-wrap items-center gap-2">
                <BranchChip name={draftBranch} tone="draft" />
                <ArrowRight className="size-4 text-muted" />
                <BranchChip name={site.branch} tone="live" />
              </div>
            </SettingsRow>
            {can(ctx, "history.restore") && can(ctx, "draft.clear") && ["owner", "admin"].includes(ctx.role) && <RepositoryRestore />}
          </SettingsSection>

          <SettingsActions>
            <Link id="repository-history" aria-label="Verlauf ansehen" href="/website?tab=history" className={buttonStyles({ variant: "secondary" })}>
              <History />
              <span className="hidden sm:inline">Verlauf ansehen</span>
            </Link>
          </SettingsActions>
        </div>
      )}
    </>
  );
}
