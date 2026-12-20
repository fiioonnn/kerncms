import { WebsiteTrail } from "@/components/layout/website-trail";
import { websiteItem } from "@/components/layout/nav";
import { PageContainer } from "@/components/layout/page-container";
import { GlobalsSection } from "../globals/globals-section";
import { HistorySection } from "../history/history-section";
import { TrashSection } from "../trash/trash-section";

export const metadata = { title: "Website" };

export default async function WebsitePage({ searchParams }: PageProps<"/website">) {
  const params = await searchParams;
  const { id: active, label } = websiteItem(params.tab);
  const initialKey = typeof params.key === "string" ? params.key : undefined;
  return (
    <PageContainer>
      <WebsiteTrail label={label} />
      {active === "globals" && <GlobalsSection key={initialKey} initialKey={initialKey} />}
      {active === "trash" && <TrashSection />}
      {active === "history" && <HistorySection params={params} />}
    </PageContainer>
  );
}
