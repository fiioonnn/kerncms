import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Settings } from "lucide-react";
import { TopbarTitle } from "@/components/layout/topbar-slot";
import { PageContainer } from "@/components/layout/page-container";
import { Avatar, Card } from "@/components/ui/display";
import { getTeam } from "@/server/queries";
import { getSiteContext } from "@/server/sites";
import { InvitationDetails, MemberActivity, MemberSettings } from "../../../team/team-members";

export const metadata = { title: "Teammitglied" };

export default async function TeamMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getSiteContext();
  if (!ctx.permissions.includes("team.read")) redirect("/settings");
  const team = await getTeam();
  const member = team.members.find(person => person.id === id);
  const invitation = team.invites.find(invite => invite.id === id);
  const person = member ?? invitation;
  if (!person) redirect("/settings?tab=team");

  return (
    <PageContainer>
      <TopbarTitle>
        <nav aria-label="Einstellungspfad" className="flex min-w-0 items-center gap-1.5 text-sm text-muted @sm/trail:gap-2.5 @sm/trail:text-base">
          <Link href="/settings" aria-label="Einstellungen" className="flex min-w-0 items-center gap-2 rounded hover:text-foreground focus-visible:outline-accent">
            <Settings className="size-[18px] shrink-0" strokeWidth={1.75} />
            <span className="hidden truncate @min-[23rem]/trail:block">Einstellungen</span>
          </Link>
          <ChevronRight className="size-3.5 shrink-0" />
          <Link href="/settings?tab=team" className="shrink-0 rounded hover:text-foreground focus-visible:outline-accent">Team</Link>
          <ChevronRight className="size-3.5 shrink-0" />
          <span aria-current="page" className="truncate font-semibold tracking-tight text-foreground">{person.name || person.email}</span>
        </nav>
      </TopbarTitle>
      {member ? (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Card className="min-w-0">
            <header className="flex items-center gap-4 border-b border-border p-5 sm:p-6">
              <Avatar name={member.name} />
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <h1 className="text-xl font-semibold tracking-tight">{member.name}</h1>
                <p className="text-sm text-muted">{member.email}</p>
              </div>
            </header>
            <MemberActivity key={member.id} siteId={ctx.site.id} userId={member.id} />
          </Card>
          <MemberSettings member={member} roles={team.roles} me={team.me}
            hasOtherOwner={team.members.some(person => person.id !== member.id && person.role === "owner")} />
        </div>
      ) : invitation && <InvitationDetails invite={invitation} roles={team.roles} />}
    </PageContainer>
  );
}
