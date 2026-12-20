import { redirect } from "next/navigation";
import { Inbox, Lock } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { TopbarTitle } from "@/components/layout/topbar-slot";
import { Card } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/empty-state";
import { getForms } from "@/server/queries";
import { getSiteContext } from "@/server/sites";
import { FormsInbox } from "./forms-inbox";

export const metadata = { title: "Formulare" };

export default async function FormsPage({ searchParams }: PageProps<"/forms">) {
  const { open, form, tab } = await searchParams;
  if (typeof open === "string" && /^[a-f0-9-]{36}$/i.test(open)) {
    const params = new URLSearchParams();
    if (typeof form === "string") params.set("form", form);
    if (typeof tab === "string") params.set("tab", tab);
    redirect(`/forms/${open}${params.size ? "?" + params : ""}`);
  }
  return (
    <>
      <TopbarTitle>
        <h1 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold tracking-tight @sm/trail:gap-2.5 @sm/trail:text-base">
          <Inbox aria-hidden="true" className="size-[18px] shrink-0 text-muted" strokeWidth={1.75} />
          <span className="truncate">Formulare</span>
        </h1>
      </TopbarTitle>
      <FormsContent />
    </>
  );
}

async function FormsContent() {
  const ctx = await getSiteContext();
  if (!ctx.permissions.includes("forms.read")) {
    return (
      <PageContainer>
        <Card>
          <EmptyState icon={Lock} title="Kein Zugriff" description="Du hast keine Berechtigung, Formular-Nachrichten zu lesen." />
        </Card>
      </PageContainer>
    );
  }
  const { forms, submissions, canConfigure } = await getForms();
  return <FormsInbox forms={forms} initial={submissions} canConfigure={canConfigure} />;
}
