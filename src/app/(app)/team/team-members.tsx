"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ChevronRight, Loader2, MailCheck, MailWarning, Mail, UserMinus, UserPlus, Users } from "lucide-react";
import { CopyButton } from "@/components/actions/common";
import { Button, buttonStyles } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Avatar, Badge, Card } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Label } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { formatDateTime } from "@/components/collections/format";
import { formatDate } from "@/lib/admin-format";
import { useKern, type KernClientData } from "@/components/kern/kern-provider";
import { can, effective, mayDelegate, standardRoles, type SiteRole } from "@/lib/permissions";
import { MemberRights, type Team } from "./roles-matrix";
import { roleLabels } from "@/lib/kern-types";
import { memberActivity, changeRole, inviteMember, removeMember, revokeInvite } from "@/server/actions/team";

type Member = Team["members"][number];
type Invite = Team["invites"][number];

function assignable(kern: KernClientData, roles: SiteRole[]) {
  return [
    ...standardRoles
      .filter((role) => mayDelegate(kern, role, effective({ role, customRoleId: null })))
      .map((role) => ({ value: role as string, label: roleLabels[role] as string })),
    ...roles.filter((r) => mayDelegate(kern, "viewer", effective({ role: "viewer", customRoleId: r.id }, r))).map((r) => ({ value: r.id, label: r.name })),
  ];
}

const rowClass = "flex w-full cursor-pointer items-center gap-3 px-4 py-4 text-left rounded-2xl border border-border bg-surface shadow-card transition-colors hover:border-border-strong focus-visible:outline-accent focus-visible:-outline-offset-2 sm:px-6";

export function TeamTables({ team }: { team: Team }) {
  const { me, members, invites, roles } = team;
  const kern = useKern();
  const canManage = can(kern, "team.invite");
  return (
    <div className="flex flex-col gap-6">
      <div className="@container">
        {members.length === 0 && (!canManage || invites.length === 0) ? (
          <EmptyState
            icon={Users}
            title="Noch keine Mitglieder"
            description={
              canManage ? "Lade die erste Person ein, um gemeinsam an dieser Website zu arbeiten." : "Hier erscheinen die Mitglieder dieser Website."
            }
          />
        ) : (
          <ul className="grid gap-3" aria-label="Mitglieder und Einladungen">
            {members.map((member) => {
              const custom = roles.find((r) => r.id === member.customRoleId);
              return (
                <li key={member.id}>
                  <Link href={`/settings/team/${encodeURIComponent(member.id)}`}
                    className={rowClass}>
                    <Avatar name={member.name} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="truncate font-medium">{member.name}{member.id === me && " (Du)"}</span><Badge className="max-w-full text-xs"><span className="truncate">{custom?.name ?? roleLabels[member.role]}</span></Badge></span>
                      <span className="block truncate text-sm text-muted">{member.email}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted" />
                  </Link>
                </li>
              );
            })}
            {canManage && invites.map((invite) => <InviteRow key={invite.id} invite={invite} roles={roles} />)}
          </ul>
        )}
      </div>

    </div>
  );
}

export function MemberSettings({ member, roles, hasOtherOwner, me }: {
  member: Member;
  roles: SiteRole[];
  hasOtherOwner: boolean;
  me: string;
}) {
  const kern = useKern();
  const router = useRouter();
  const items = assignable(kern, roles);
  const custom = roles.find((r) => r.id === member.customRoleId);
  const rights = effective(member, custom);
  const editable = member.id !== me && mayDelegate(kern, member.role, rights) &&
    (member.role !== "owner" || hasOtherOwner);
  const [pending, startTransition] = useTransition();

  function setRole(member: Member, role: string) {
    if (role === (member.customRoleId ?? member.role)) return;
    startTransition(async () => {
      const result = await changeRole(kern.site.id, member.id, role);
      if (!result.ok) toast.error("Rolle nicht geändert", { description: result.error });
      else { router.refresh(); toast.success(`${member.name} ist jetzt ${items.find((i) => i.value === role)?.label}`); }
    });
  }

  return (
    <aside className="flex min-w-0 flex-col gap-5">
      <Card className="flex flex-col gap-3 p-5 sm:p-6">
        <h2 className="text-lg font-semibold tracking-tight">Einstellungen</h2>
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted">Rolle</span>
          {editable && can(kern, "team.assign") ? (
            <Select aria-label={`Rolle von ${member.name}`} items={items} value={member.customRoleId ?? member.role}
              disabled={pending} className="min-w-0 max-w-full" onValueChange={(v) => setRole(member, v)} />
          ) : <span>{custom?.name ?? roleLabels[member.role]}</span>}
        </div>
        <p className="text-sm text-muted">Dabei seit {formatDate(member.since)}</p>
      </Card>
      <Card className="flex flex-col gap-3 p-5 sm:p-6">
        <h2 className="text-lg font-semibold tracking-tight">Rechte</h2>
        <MemberRights key={member.customRoleId ?? member.role} member={member} roles={roles}
          editable={editable && can(kern, "team.grant") && (member.extras.length > 0 || (member.role !== "owner" && member.role !== "admin"))} />
      </Card>
      {editable && can(kern, "team.remove") && (
        <div className="flex justify-center">
          <ConfirmDialog trigger={<><UserMinus />Aus dem Team entfernen</>} triggerClassName={buttonStyles({ variant: "ghost", className: "text-danger" })}
            title={`${member.name} entfernen?`} description="Die Person verliert den Zugriff auf diese Website. Ihre Änderungen bleiben im Verlauf."
            confirmLabel="Entfernen" danger onConfirm={() => startTransition(async () => {
              const result = await removeMember(kern.site.id, member.id);
              if (!result.ok) toast.error("Entfernen fehlgeschlagen", { description: result.error });
              else { router.replace("/settings?tab=team"); toast.success(`${member.name} entfernt`); }
            })} />
        </div>
      )}
    </aside>
  );
}

export function MemberActivity({ siteId, userId }: { siteId: string; userId: string }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof memberActivity>> | null>(null);
  useEffect(() => {
    let current = true;
    memberActivity(siteId, userId).then((value) => { if (current) setResult(value); })
      .catch(() => { if (current) setResult({ ok: false, error: "Nicht verfügbar" }); });
    return () => { current = false; };
  }, [siteId, userId]);
  if (!result?.ok) return <p className="p-6 text-sm text-muted">{result ? "Aktivitäten nicht verfügbar." : "Aktivitäten werden geladen…"}</p>;
  const { last, entries } = result.data;
  return (
    <section className="p-5 sm:p-6">
      <h2 className="text-lg font-semibold tracking-tight">Letzte Änderungen</h2>
      <p className="mt-1 mb-3 text-sm text-muted">Zuletzt aktiv · {last ? formatDateTime(last) : "Noch nicht erfasst"}</p>
      {!entries.length && <p className="text-sm text-muted">Noch keine gespeicherten Änderungen oder Veröffentlichungen.</p>}
      <ul className="divide-y divide-border">
        {entries.map((entry, i) => <li key={i} className="py-2 text-sm">
          <p className="[overflow-wrap:anywhere]">{entry.message}</p><p className="text-muted">{entry.type} · {formatDateTime(entry.date)}</p>
        </li>)}
      </ul>
    </section>
  );
}

function InviteRow({ invite, roles }: { invite: Invite; roles: SiteRole[] }) {
  const custom = roles.find(r => r.id === invite.customRoleId);
  return (
    <li>
      <Link href={`/settings/team/${encodeURIComponent(invite.id)}`} className={rowClass + " flex-wrap @2xl:flex-nowrap"}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-subtle text-muted">
          <Mail className="size-5" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="truncate font-medium">{invite.name || invite.email}</span><Badge className="max-w-full text-xs"><span className="truncate">{custom?.name ?? roleLabels[invite.role]}</span></Badge></span>
          {invite.name && <span className="block truncate text-sm text-muted">{invite.email}</span>}
        </span>
        <span className="order-last flex w-full flex-wrap items-center gap-2 @2xl:order-none @2xl:w-auto">
          <Badge>Gültig bis {formatDate(invite.expiresAt)}</Badge>
          <Badge tone="warning" dot>Einladung offen</Badge>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted" />
      </Link>
    </li>
  );
}

export function InvitationDetails({ invite, roles }: { invite: Invite; roles: SiteRole[] }) {
  const kern = useKern();
  const router = useRouter();
  const custom = roles.find(r => r.id === invite.customRoleId);
  const rights = effective(invite, custom);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Card className="min-w-0 p-5 sm:p-6">
        <Badge tone="warning" dot>Einladung offen</Badge>
        <h1 className="mt-3 text-xl font-semibold tracking-tight [overflow-wrap:anywhere]">{invite.name || invite.email}</h1>
        {invite.name && <p className="text-sm text-muted [overflow-wrap:anywhere]">{invite.email}</p>}
        <p className="mt-4 text-sm">Gültig bis {formatDateTime(invite.expiresAt)}</p>
        {can(kern, "team.invite") && mayDelegate(kern, invite.role, rights) && (
          <ConfirmDialog trigger="Einladung zurückziehen" triggerClassName={buttonStyles({ variant: "secondary", className: "mt-5 text-danger" })}
            title="Einladung zurückziehen?" description={`Der Einladungslink für ${invite.email} wird ungültig.`}
            confirmLabel="Zurückziehen" danger onConfirm={async () => {
              const result = await revokeInvite(kern.site.id, invite.id);
              if (!result.ok) toast.error("Zurückziehen fehlgeschlagen", { description: result.error });
              else { router.replace("/settings?tab=team"); toast.success("Einladung zurückgezogen"); }
            }} />
        )}
      </Card>
      <Card className="min-w-0 p-5 sm:p-6">
        <h2 className="mb-3 font-medium [overflow-wrap:anywhere]">{custom?.name ?? roleLabels[invite.role]} · {rights.length} Rechte</h2>
        <MemberRights member={invite} roles={roles} editable={false} />
      </Card>
    </div>
  );
}

export function InviteDialog({ roles }: { roles: SiteRole[] }) {
  const kern = useKern();
  const items = assignable(kern, roles);
  const defaultRole = items.find((i) => i.value === "editor")?.value ?? items[0]?.value ?? "";
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(defaultRole);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ email: string; link: string; mailed: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  if (!items.length) return null;

  function reset() {
    setName("");
    setEmail("");
    setRole(defaultRole);
    setError(null);
    setResult(null);
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      const res = await inviteMember({ name, email, role, siteId: kern.site.id });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setResult({ email: email.trim().toLowerCase(), ...res.data });
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) reset();
      }}
    >
      <Button aria-label="Person einladen" onClick={() => setOpen(true)}>
        <UserPlus />
        <span className="hidden sm:inline">Person einladen</span>
      </Button>
      {result ? (
        <DialogContent
          title={result.mailed ? `Einladung an ${result.email} verschickt` : "Einladung angelegt"}
          description={
            result.mailed
              ? "Die Person bekommt eine E-Mail mit dem Link. Du kannst ihn auch selbst weitergeben."
              : "Die E-Mail konnte nicht verschickt werden. Gib den Link bitte selbst weiter."
          }
          size="sm"
          footer={<DialogClose className={buttonStyles()}>Fertig</DialogClose>}
        >
          <div className="flex flex-col gap-4">
            <div
              className={
                result.mailed
                  ? "flex items-center gap-3 rounded-xl bg-success-soft px-4 py-3 text-[15px] text-success"
                  : "flex items-center gap-3 rounded-xl bg-warning-soft px-4 py-3 text-[15px] text-warning"
              }
            >
              {result.mailed ? <MailCheck className="size-5 shrink-0" /> : <MailWarning className="size-5 shrink-0" />}
              {result.mailed ? "E-Mail verschickt" : "E-Mail nicht verschickt"}
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-[15px] font-medium">Einladungslink</span>
              <code className="rounded-xl border border-border bg-subtle/50 px-4 py-3 font-mono text-sm break-all">{result.link}</code>
              <div>
                <CopyButton value={result.link} label="Link kopieren" />
              </div>
              <span className="text-sm text-muted">Gilt 7 Tage und nur für {result.email}.</span>
            </div>
          </div>
        </DialogContent>
      ) : (
        <DialogContent
          title="Person einladen"
          description="Die Person bekommt einen Link per E-Mail und meldet sich damit an."
          size="sm"
          footer={
            <>
              <DialogClose className={buttonStyles({ variant: "secondary" })} disabled={pending}>
                Abbrechen
              </DialogClose>
              <Button onClick={submit} disabled={pending || !name.trim() || !email.trim()}>
                {pending && <Loader2 className="animate-spin" />}
                Einladen
              </Button>
            </>
          }
        >
          <form
            className="flex flex-col gap-6"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <Field>
              <Label>Name</Label>
              <Input value={name} onChange={e => setName(e.target.value)} required maxLength={120} autoComplete="off" />
            </Field>
            <Field invalid={Boolean(error)}>
              <Label>E-Mail</Label>
              <Input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Select label="Rolle" items={items} value={role} onValueChange={(v) => setRole(String(v))} />
            {error && (
              <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[15px] text-danger">
                {error}
              </p>
            )}
          </form>
        </DialogContent>
      )}
    </Dialog>
  );
}
