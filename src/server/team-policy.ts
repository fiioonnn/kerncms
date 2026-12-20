import { can, effective, mayDelegate, standardRoles, type Assignment, type Permission, type SiteRole } from "../lib/permissions";

// The caller supplies only the rows locked for the current site.
export function teamPolicy(
  user: { id: string; isAdmin: boolean },
  permission: Permission | "leave",
  members: (Assignment & { userId: string })[],
  roles: SiteRole[],
) {
  const me = members.find((m) => m.userId === user.id);
  const assignment = me ?? ({ role: "owner", customRoleId: null } as const);
  const custom = (m: Assignment) => roles.find((r) => r.id === m.customRoleId);
  const actor = { role: assignment.role, permissions: effective(assignment, custom(assignment)) };
  if ((!me && !user.isAdmin) || (permission !== "leave" && !can(actor, permission))) throw new Error("Dafür fehlen dir die Rechte.");

  function check(m: Assignment) {
    if (m.customRoleId !== null && !custom(m)) throw new Error("Unbekannte Rolle.");
    if (!mayDelegate(actor, m.role, effective(m, custom(m)))) throw new Error("Du darfst nur Rechte vergeben und verwalten, die du selbst hast.");
  }

  function resolve(value: string) {
    const role = standardRoles.find((r) => r === value);
    const own = roles.find((r) => r.id === value);
    if (!role && !own) throw new Error("Unbekannte Rolle.");
    const result: Assignment = { role: role ?? "viewer", customRoleId: own?.id ?? null };
    check(result);
    return result;
  }

  function target(userId: string) {
    const member = members.find((m) => m.userId === userId);
    if (!member) throw new Error("Diese Person ist nicht im Team.");
    if (permission === "leave" && member.userId !== user.id) throw new Error("Du kannst nur selbst austreten.");
    if (member.userId === user.id && permission !== "leave") throw new Error("Du kannst deine eigenen Rechte nicht ändern.");
    check(member);
    if (member.role === "owner" && members.filter((m) => m.role === "owner").length === 1) {
      throw new Error("Die Website braucht mindestens einen Inhaber.");
    }
    return member;
  }

  function checkRoleEdit(id: string | null, permissions: Permission[]) {
    const draft = { id: id ?? "new", name: "", permissions };
    if (!mayDelegate(actor, "viewer", effective({ role: "viewer", customRoleId: draft.id }, draft))) {
      throw new Error("Du kannst nur eigene Rechte vergeben.");
    }
    if (id === null) return;
    if (id === me?.customRoleId) throw new Error("Du kannst deine eigene Rolle nicht bearbeiten.");
    check({ role: "viewer", customRoleId: id });
    for (const m of members.filter((m) => m.customRoleId === id)) check(m);
  }
  return { check, resolve, target, checkRoleEdit };
}
