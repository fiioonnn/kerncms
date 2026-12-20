import { redirect } from "next/navigation";
import { getSiteContext } from "@/server/sites";
import { CollectionForm } from "@/components/collections/collection-form";
import { PageContainer } from "@/components/layout/page-container";
import { getCollection } from "@/server/queries";
import { collectionTitle } from "@/server/titles";

export async function generateMetadata({ params }: PageProps<"/collections/[slug]/new">) {
  return collectionTitle((await params).slug, "");
}

export default async function NewEntryPage({ params }: PageProps<"/collections/[slug]/new">) {
  const { slug } = await params;
  if (!(await getSiteContext()).permissions.includes("entries.create")) redirect(`/collections/${slug}`);
  const { collection } = await getCollection(slug);

  return (
    <PageContainer className="pt-4 lg:pt-4">
      <CollectionForm collection={collection} />
    </PageContainer>
  );
}
