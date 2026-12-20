"use client";

import { useState, useTransition } from "react";
import { Check, ChevronDown, EllipsisVertical, Pencil, Trash2, Plus, X } from "lucide-react";
import { useKern } from "@/components/kern/kern-provider";
import { Button, buttonStyles } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Label } from "@/components/ui/field";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Tooltip, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/overlay";
import { SearchSelect } from "@/components/ui/search-select";
import { toast } from "@/components/ui/toast";
import { roleLabels } from "@/lib/kern-types";
import { can, catalogue, effective, mayDelegate, standardRoles, type Permission, type SiteRole } from "@/lib/permissions";
import { deleteRole, saveRole, setExtraPermissions } from "@/server/actions/team";
import type { getTeam } from "@/server/queries";

export type Team = Awaited<ReturnType<typeof getTeam>>;
type Member = Team["members"][number];

export function RightsList({ rights, onRemove }: { rights: Permission[]; onRemove?: (key: Permission) => void }) {
  const kern = useKern();
  return (
    <ul className="flex flex-wrap gap-2">
      {catalogue.filter(([key]) => rights.includes(key)).map(([key, label]) => (
        <li key={key} className="flex max-w-full items-center gap-1 rounded-xl bg-subtle px-3 py-1.5 text-sm">
          {label}
          {onRemove && can(kern, key) && (
            <button type="button" className="flex size-6 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-danger"
              aria-label={label + " entfernen"} onClick={() => onRemove(key)}><X className="size-4" /></button>
          )}
        </li>
      ))}
    </ul>
  );
}

function RightsDialog({
  initial,
  member,
  inherited = [],
  editable,
  onClose,
}: {
  initial: SiteRole;
  member?: Member;
  inherited?: Permission[];
  editable: boolean;
  onClose: () => void;
}) {
  const kern = useKern();
  const [name, setName] = useState(initial.name);
  const [keys, setKeys] = useState(initial.permissions);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const all = effective({ role: "viewer", customRoleId: "selection" }, { id: "selection", name, permissions: [...inherited, ...keys] });
  const options = catalogue.filter(([key]) => can(kern, key) && !all.includes(key))
    .map(([value, label, , hint]) => ({ value, label, hint }));
  const fixed = all.filter((key) => !keys.includes(key));
  function save() {
    start(async () => {
      const result = member ? await setExtraPermissions(kern.site.id, member.id, keys) : await saveRole(kern.site.id, initial.id || null, name, keys);
      if (!result.ok) return setError(result.error);
      toast.success(member ? "Zusatzrechte gespeichert" : "Rolle gespeichert");
      onClose();
    });
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        size="lg" initialFocus={false}
        title={member ? `Rechte von ${member.name}` : !editable ? name : initial.id ? "Rolle bearbeiten" : "Neue Rolle"}
        description={
          member
            ? "Zusatzrechte gelten nur für diese Person und bleiben bei einem Rollenwechsel erhalten. Rechte aus der Rolle sind fest vorgegeben."
            : "Mitglieder können Website-Inhalte, Vorschau und Verlauf ansehen. Änderungen an einer Rolle gelten für alle zugewiesenen Personen und offenen Einladungen."
        }
        footer={
          <>
            {error && (
              <p role="alert" className="mr-auto text-sm text-danger">
                {error}
              </p>
            )}
            <DialogClose className={buttonStyles({ variant: "secondary" })}>{editable ? "Abbrechen" : "Schließen"}</DialogClose>
            {editable && (
              <Button disabled={pending || !name.trim()} onClick={save}>
                Speichern
              </Button>
            )}
          </>
        }
      >
        {editable && !member && (
          <Field>
            <Label>Rollenname</Label>
            <Input maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Bildredaktion" />
          </Field>
        )}
        <div className="flex flex-col gap-4 pt-4">
          {editable && !pending && options.length > 0 && (
            <SearchSelect key={keys.join(",")} items={options} label="Recht hinzufügen" onSelect={(item) => {
              const selected = options.find((option) => option.value === item.value);
              if (selected) setKeys([...keys, selected.value]);
            }} />
          )}
          <h3 className="font-medium">{member ? "Persönliche Zusatzrechte" : "Berechtigungen"} · {keys.length}</h3>
          {keys.length ? <RightsList rights={keys} onRemove={editable && !pending ? (key) => setKeys(keys.filter((other) => other !== key)) : undefined} /> :
            <p className="text-sm text-muted">{member ? "Es gelten die Rechte der Rolle." : "Noch keine Rechte ausgewählt."}</p>}
          {fixed.length > 0 && (
            <details className="border-t border-border pt-3">
              <summary className="cursor-pointer text-sm font-medium">Aus der Rolle oder automatisch enthalten · {fixed.length}</summary>
              <div className="pt-3"><RightsList rights={fixed} /></div>
            </details>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function MemberRights({ member, roles, editable }: {
  member: Member | Team["invites"][number];
  roles: SiteRole[];
  editable: boolean;
}) {
  const kern = useKern();
  const custom = roles.find(role => role.id === member.customRoleId);
  const inherited = effective({ ...member, extras: [] }, custom);
  const original = "extras" in member ? member.extras : [];
  const [extras, setExtras] = useState(original);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const rights = effective({ ...member, extras }, custom);
  const changed = extras.length !== original.length || original.some(key => !extras.includes(key));
  const options = catalogue.filter(([, label, , group]) =>
    (group + " " + label).toLowerCase().includes(query.trim().toLowerCase()));
  function save() {
    if (!editable || !("extras" in member)) return;
    start(async () => {
      const result = await setExtraPermissions(kern.site.id, member.id, extras);
      if (!result.ok) return void toast.error("Rechte nicht gespeichert", { description: result.error });
      toast.success("Zusatzrechte gespeichert");
      setOpen(false);
    });
  }
  return (
    <Popover open={open} onOpenChange={next => {
      if (pending) return;
      setQuery("");
      setExtras(original);
      setOpen(next);
    }}>
      <PopoverTrigger className={buttonStyles({ variant: "secondary", className: "w-full justify-between" })}>
        {effective(member, custom).length} aktive Rechte <ChevronDown />
      </PopoverTrigger>
      <PopoverContent className="flex max-h-[min(34rem,var(--available-height))] max-w-[calc(100vw-2rem)] flex-col overflow-hidden">
        <div className="border-b border-border p-3">
          <Input type="search" aria-label="Rechte suchen" placeholder="Rechte suchen" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        <div className="min-h-0 overflow-y-auto p-2">
          {!options.length && <p className="p-3 text-sm text-muted">Keine Treffer</p>}
          {options.map(([key, label, , group], index) => {
            const active = rights.includes(key);
            const extra = extras.includes(key);
            const role = inherited.includes(key);
            const locked = !editable || pending || !can(kern, key) || (active && !extra);
            return (
              <div key={key}>
                {options[index - 1]?.[3] !== group && <h3 className="px-2 pt-3 pb-1 text-xs font-medium text-muted">{group}</h3>}
                <button type="button" disabled={locked} aria-pressed={active}
                  className="flex w-full items-center gap-2 rounded-lg p-2 text-left text-sm enabled:cursor-pointer enabled:hover:bg-subtle"
                  onClick={() => setExtras(extra ? extras.filter(p => p !== key) : [...extras, key])}>
                  <Check aria-hidden className={active ? "size-4 shrink-0 text-accent" : "invisible size-4 shrink-0"} />
                  <span className="flex-1">{label}</span>
                  {active && <span className="text-xs text-muted">{role ? extra ? "Rolle + Extra" : "Rolle" : extra ? "Extra" : "Automatisch"}</span>}
                </button>
              </div>
            );
          })}
        </div>
        {editable && <div className="border-t border-border p-3">
          <p className="mb-3 text-xs text-muted">Extras bleiben beim Rollenwechsel erhalten. Rechte aus der Rolle sind fest.</p>
          <Button className="w-full" disabled={!changed || pending} onClick={save}>Zusatzrechte speichern</Button>
        </div>}
      </PopoverContent>
    </Popover>
  );
}

function RoleRights({ role, custom }: { role: SiteRole; custom: boolean }) {
  const [query, setQuery] = useState("");
  const rights = custom ? effective({ role: "viewer", customRoleId: role.id }, role) : role.permissions;
  const options = catalogue.filter(([key, label, , group]) =>
    rights.includes(key) && (group + " " + label).toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Popover onOpenChange={() => setQuery("")}>
      <PopoverTrigger aria-label={`Rechte von ${role.name}`} className={buttonStyles({ variant: "secondary", size: "sm" })}>
        Rechte <ChevronDown />
      </PopoverTrigger>
      <PopoverContent className="flex max-h-[min(34rem,var(--available-height))] max-w-[calc(100vw-2rem)] flex-col overflow-hidden">
        <div className="border-b border-border p-3">
          <Input type="search" aria-label="Rechte suchen" placeholder="Rechte suchen" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        <div className="min-h-0 overflow-y-auto p-2">
          {!options.length && <p className="p-3 text-sm text-muted">{rights.length ? "Keine Treffer" : "Keine Rechte"}</p>}
          {options.map(([key, label, , group], index) => (
            <div key={key}>
              {options[index - 1]?.[3] !== group && <h3 className="px-2 pt-3 pb-1 text-xs font-medium text-muted">{group}</h3>}
              <div className="flex items-center gap-2 p-2 text-sm"><Check aria-hidden className="size-4 shrink-0 text-accent" />{label}</div>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function RolesMatrix({ team }: { team: Team }) {
  const kern = useKern();
  const manage = can(kern, "team.roles");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ role: SiteRole; editable: boolean } | null>(null);
  const standard = standardRoles.map((role) => ({ id: role, name: roleLabels[role], permissions: effective({ role, customRoleId: null }) }));
  return (
    <div id="custom-roles">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4">
        <h2 className="text-lg font-semibold tracking-tight">Rollen</h2>
        {manage && (
          <Button size="sm" onClick={() => setDialog({ role: { id: "", name: "", permissions: [] }, editable: true })}>
            <Plus />
            Neue Rolle
          </Button>
        )}
      </div>

      {[team.roles, standard].map((roles, index) => (
        <div key={index}>
          {!!roles.length && <h3 className="bg-subtle px-4 py-2 text-sm font-medium text-muted">{index === 0 ? "Eigene Rollen" : "Standardrollen"}</h3>}
          {!!roles.length && (
            <div className="divide-y divide-border">
              {roles.map((role) => {
                const members = team.members.filter((m) => (m.customRoleId ?? m.role) === role.id);
                const editable =
                  index === 0 &&
                  manage &&
                  team.customRoleId !== role.id &&
                  mayDelegate(kern, "viewer", effective({ role: "viewer", customRoleId: role.id }, role)) &&
                  members.every((m) => mayDelegate(kern, m.role, effective(m, role)));
                return (
                  <div key={role.id} className="flex flex-wrap items-center gap-2 p-4">
                    <div className="mr-auto min-w-0 flex-[1_1_8rem]">
                      <p className="break-words font-medium">{role.name}</p>
                      <p className="text-sm text-muted">
                        {members.length === 1 ? "1 Mitglied" : `${members.length} Mitglieder`}
                        {team.invitedRoleIds.includes(role.id) && " · In offenen Einladungen verwendet"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <RoleRights role={role} custom={index === 0} />
                      {editable && (
                        <Menu>
                          <Tooltip label="Mehr">
                            <MenuTrigger aria-label={`Aktionen für ${role.name}`} className={buttonStyles({ variant: "ghost", size: "icon", className: "size-9" })}>
                              <EllipsisVertical />
                            </MenuTrigger>
                          </Tooltip>
                          <MenuContent>
                            <MenuItem icon={Pencil} onClick={() => setDialog({ role, editable })}>Bearbeiten</MenuItem>
                            {!members.length && !team.invitedRoleIds.includes(role.id) && (
                              <MenuItem icon={Trash2} danger onClick={() => setDeleting(role.id)}>Löschen</MenuItem>
                            )}
                          </MenuContent>
                        </Menu>
                      )}
                    </div>
                    {editable && !members.length && !team.invitedRoleIds.includes(role.id) && (
                      <ConfirmDialog
                        open={deleting === role.id}
                        onOpenChange={open => !open && setDeleting(null)}
                        title={`„${role.name}“ löschen?`}
                        description="Diese Rolle wird dauerhaft entfernt."
                        confirmLabel="Löschen"
                        danger
                        onConfirm={async () => {
                          const result = await deleteRole(kern.site.id, role.id);
                          if (!result.ok) toast.error(result.error);
                          else toast.success("Rolle gelöscht");
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ))}
      {dialog && <RightsDialog initial={dialog.role} editable={dialog.editable} onClose={() => setDialog(null)} />}
    </div>
  );
}
