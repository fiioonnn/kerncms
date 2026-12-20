import { CollectionForm } from "@/components/collections/collection-form";
import { PageContainer } from "@/components/layout/page-container";
import { getEntry } from "@/server/queries";
import { collectionTitle } from "@/server/titles";

export async function generateMetadata({ params }: PageProps<"/collections/[slug]/[id]">) {
  const { slug, id } = await params;
  return collectionTitle(slug, decodeURIComponent(id));
}

export default async function EditEntryPage({ params }: PageProps<"/collections/[slug]/[id]">) {
  const { slug, id } = await params;
  const entry = await getEntry(slug, decodeURIComponent(id));

  return (
    <PageContainer className="pt-4 lg:pt-4">
      <CollectionForm
        key={entry.id}
        collection={entry.collection}
        id={entry.id}
        initialValues={entry.values}
        status={entry.status}
      />
    </PageContainer>
  );
}
