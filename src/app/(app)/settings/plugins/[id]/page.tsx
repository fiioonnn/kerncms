import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Settings } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { TopbarTitle } from "@/components/layout/topbar-slot";
import { Card } from "@/components/ui/display";
import { pluginCatalog } from "@/server/plugin-catalog";
import { installedPlugins } from "@/server/plugins";
import { getSiteContext } from "@/server/sites";
import { PluginAccess, PluginCard } from "../../plugin-store";
import { PluginGallery } from "./plugin-gallery";

export const metadata = { title: "Plugin-Details" };

const descriptions: Record<string, string[]> = {
  booking: [
    "Ihre Besucher können auf der Website einen Wunschtermin anfragen. Das Formular erfasst Name, E-Mail-Adresse, Datum und eine optionale Nachricht. Die Anfrage reserviert keinen Kalendereintrag. Sie vereinbaren den Termin direkt mit der anfragenden Person.",
    "Die Installation legt eine Terminseite im Entwurf an. Im Editor können Sie den Bereich „Terminbuchung“ auch auf anderen Seiten einfügen und die Überschrift anpassen. Veröffentlichen Sie den Entwurf, sobald das Formular bereit ist.",
    "Eingehende Anfragen finden berechtigte Teammitglieder unter „Terminbuchung“. Die neuesten Einträge stehen oben.",
  ],
  "test-kit": [
    "Prüfen Sie an einer Beispielseite, wie Plugins mit kerncms zusammenarbeiten. Die Installation ergänzt Ihren Entwurf um eine Testseite, einen wiederverwendbaren Seitenbereich und eine Variable für dessen Titel.",
    "Die Schaltfläche „Testereignis senden“ auf der Testseite prüft, ob die Website ein Ereignis im Plugin-Speicher ablegen kann. Sie können den Testbereich im Editor verschieben und die Überschrift bearbeiten.",
    "Über „Prüfung starten“ testen Sie die CMS-Schnittstellen. Die Ergebnisliste zeigt, welche Prüfungen erfolgreich waren. Der Speichertest schreibt einen temporären Datensatz, liest ihn und entfernt ihn anschließend wieder.",
  ],
};

export default async function PluginDetails({ params }: { params: Promise<{ id: string }> }) {
  const { user, site } = await getSiteContext();
  if (!user.canManagePlugins) notFound();
  const { id } = await params;
  const active = installedPlugins(site.id).find(p=>p.id===id);
  const plugin = active ?? pluginCatalog().find(candidate => candidate.id === id);
  if (!plugin) notFound();
  const { name, version, permissions, description } = plugin;
  const installed = Boolean(active);
  const item = { endpoint: plugin.endpoint, logo: plugin.logo, cover: plugin.screenshots?.[0], id, name, version, permissions, description, installed };
  return (
    <PageContainer>
      <TopbarTitle>
        <nav aria-label="Plugin-Pfad" className="flex min-w-0 items-center gap-2 text-sm text-muted @sm/trail:text-base">
          <Link className="hidden items-center gap-2 hover:text-foreground @sm/trail:flex" href="/settings">
            <Settings className="size-[18px]" />Einstellungen
          </Link>
          <ChevronRight className="hidden size-3.5 shrink-0 @sm/trail:block" />
          <Link className="shrink-0 hover:text-foreground" href="/settings?tab=plugins">Plugins</Link>
          <ChevronRight className="size-3.5 shrink-0" />
          <span className="truncate font-semibold text-foreground" aria-current="page">{name}</span>
        </nav>
      </TopbarTitle>
      <div className="grid min-w-0 gap-5">
        <PluginCard key={site.id + id + installed} item={item} siteId={site.id} siteName={site.name} detail />
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <PluginGallery id={id} screenshots={plugin.screenshots} name={name} />
          <Card className="grid gap-3 p-6">
            <h2 className="text-lg font-semibold tracking-tight">Über {name}</h2>
            {(plugin.details?.split(/\n{2,}/) ?? descriptions[id] ?? [description]).map((text, index) => <p key={index} className="whitespace-pre-line wrap-anywhere text-[15px] leading-relaxed text-muted">{text}</p>)}
          </Card>
        </div>
        <Card className="p-6"><PluginAccess item={item} /></Card>
      </div>
    </PageContainer>
  );
}
