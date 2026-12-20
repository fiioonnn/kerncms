import { Card } from "@/components/ui/display";
import { SettingsSearch } from "../settings/settings-search";
import { getTeam } from "@/server/queries";
import { getSiteContext } from "@/server/sites";
import { RolesMatrix } from "./roles-matrix";
import { InviteDialog, TeamTables } from "./team-members";

export async function TeamSection() {
  const [team, ctx] = await Promise.all([getTeam(), getSiteContext()]);


  return (
    <>
      <div className="mb-5 flex items-center gap-3">
        <SettingsSearch />
        {ctx.permissions.includes("team.invite") && <div id="invite" className="ml-auto shrink-0"><InviteDialog roles={team.roles} /></div>}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div id="members" className="min-w-0"><TeamTables team={team} /></div>
        <Card id="roles" className="min-w-0 overflow-hidden">
          <RolesMatrix team={team} />
        </Card>
      </div>
    </>
  );
}
