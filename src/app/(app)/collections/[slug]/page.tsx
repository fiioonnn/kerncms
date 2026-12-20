import { EntriesTable } from "@/components/collections/entries-table";
import { formatChange } from "@/components/collections/format";
import { PageContainer } from "@/components/layout/page-container";
import { getCollection } from "@/server/queries";
import { collectionTitle } from "@/server/titles";

export async function generateMetadata({ params }: PageProps<"/collections/[slug]">) {
  return collectionTitle((await params).slug);
}

export default async function CollectionPage({ params }: PageProps<"/collections/[slug]">) {
  const { slug } = await params;
  const { collection, entries } = await getCollection(slug);
  const rows = entries.map((entry) => ({ ...entry, updatedLabel: formatChange(entry.updatedAt) }));

  return (
    <PageContainer className="pt-4 lg:pt-4">
      <EntriesTable collection={collection} entries={rows} />
    </PageContainer>
  );
}
