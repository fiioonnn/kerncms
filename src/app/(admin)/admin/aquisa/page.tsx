import { PageContainer } from "@/components/layout/page-container";
import { Card, CardContent, CardHeader, PageHeader } from "@/components/ui/display";
import { aquisaStatus } from "@/server/aquisa";
import { AquisaConnect } from "./aquisa-connect";

export const metadata = { title: "Aquisa" };

export default async function AquisaPage({ searchParams }: PageProps<"/admin/aquisa">) {
  const [params, status] = await Promise.all([searchParams, aquisaStatus()]);
  const result = params.result === "connected" || params.result === "denied" || params.result === "failed" ? params.result : null;
  return (
    <PageContainer>
      <PageHeader title="Aquisa" description="Kunden aus Aquisa übernehmen, statt sie hier noch einmal abzutippen." />
      <div className="max-w-2xl">
        <Card>
          <CardHeader title="Verbindung zu Aquisa" description="Ein Administrator von Aquisa erlaubt es einmal auf der Seite von Aquisa. kerncms darf danach nur die Kundenliste lesen." />
          <CardContent>
            <AquisaConnect
              connected={status.connected}
              url={status.connected ? status.url : ""}
              connectedAt={status.connected ? status.connectedAt.toISOString() : null}
              result={result}
            />
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
