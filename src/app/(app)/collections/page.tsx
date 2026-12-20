import Link from "next/link";
import { Layers } from "lucide-react";
import { CollectionTrail } from "@/components/collections/collection-trail";
import { EditorOnly } from "@/components/collections/editor-only";
import { NamedIcon } from "@/components/collections/lucide-icon";
import { PageContainer } from "@/components/layout/page-container";
import { Card } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/empty-state";
import { collectionColors, collectionIcons } from "@/lib/collection-appearance";
import { cn } from "@/lib/utils";
import { getCollectionsOverview } from "@/server/queries";
import { AppearancePicker } from "./appearance-picker";

export const metadata = { title: "Sammlungen" };

export default async function CollectionsPage() {
  const overview = await getCollectionsOverview();
  const icons = Object.fromEntries(
    Object.keys(collectionIcons).map((name) => [name, <NamedIcon key={name} name={name} className="size-6" strokeWidth={1.75} />]),
  );

  return (
    <PageContainer className="pt-4 lg:pt-4">
      <CollectionTrail />
      {overview.length === 0 ? (
        <Card>
          <EmptyState
            icon={Layers}
            title="Keine Sammlungen"
            description="Für diese Website sind noch keine Sammlungen eingerichtet."
          />
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 min-[1300px]:grid-cols-3">
          {overview.map(({ collection, count, appearance }) => {
            const icon = appearance?.icon ?? null;
            const color = appearance?.color ?? "Blau";
            const defaultIcon = <NamedIcon name={collection.icon} className="size-6" strokeWidth={1.75} />;
            return (
              <Card key={collection.key} className="relative flex min-w-0 items-center transition-colors hover:border-border-strong">
                <Link
                  href={`/collections/${collection.key}`}
                  className="flex min-w-0 flex-1 items-center gap-4 p-5 outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-accent"
                >
                  <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl", collectionColors[color as keyof typeof collectionColors])}>
                    {icon ? icons[icon] : defaultIcon}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">{collection.label}</span>
                    <span className="text-sm text-muted">{count} {count === 1 ? "Eintrag" : "Einträge"}</span>
                  </span>
                </Link>
                <EditorOnly permission="collections.style">
                  <AppearancePicker collectionKey={collection.key} label={collection.label} icon={icon} color={color} defaultIcon={defaultIcon} icons={icons} />
                </EditorOnly>
              </Card>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}
