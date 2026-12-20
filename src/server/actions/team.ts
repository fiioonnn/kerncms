"use server";

import { and, desc, eq, gte, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { getWorkspace } from "../sites";
import { git } from "../git";
import { deploys, invites, memberships, siteRoles, users } from "@/db/schema";
import { roleLabels } from "@/lib/kern-types";
import { checkedPermissions, standardRoles, type Permission } from "@/lib/permissions";
import { run } from "../action";
import { hashToken, newToken } from "../auth";
import { cmsOrigin } from "../custom-domains";
import { sendInvite } from "../mail";
import { withTeam } from "../team-access";

export async function inviteMember(input: { name: string; email: string; role: string; siteId: string }) {
  return run(async () => {
    const name = input.name?.trim();
    if (!name || name.length > 120) throw new Error("Bitte gib einen Namen mit bis zu 120 Zeichen ein.");
    const email = input.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Bitte gib eine gültige E-Mail-Adresse ein.");
    const token = newToken();
    const { site, user, label } = await withTeam(
      "team.invite",
      async ({ tx, site, user, siteId, roles, resolve, pending }) => {
        const assignment = resolve(input.role);
        const [member] = await tx
          .select({ id: users.id })
          .from(memberships)
          .innerJoin(users, eq(users.id, memberships.userId))
          .where(and(eq(memberships.siteId, siteId), eq(users.email, email)));
        if (member) throw new Error("Diese Person ist schon im Team.");
        if (pending.some((i) => i.email === email)) throw new Error("Für diese Adresse ist noch eine Einladung offen.");
        await tx.insert(invites).values({
          id: hashToken(token),
          siteId,
          email,
          name,
          ...assignment,
          invitedBy: user.id,
          expiresAt: new Date(Date.now() + 7 * 86_400_000),
        });
        return { site, user, label: roles.find((r) => r.id === assignment.customRoleId)?.name ?? roleLabels[assignment.role] };
      },
      input.siteId,
    );
    const link = `${await cmsOrigin(site.customerId)}/invite/${token}`;
    let mailed = true;
    try {
      await sendInvite(email, site.name, user.name, label, link);
    } catch (error) {
      console.error("[kern] Einladung konnte nicht verschickt werden:", error);
      mailed = false;
    }
    revalidatePath("/settings");
    return { link, mailed };
  });
}

function mutate(expectedSite: string, permission: Permission, fn: Parameters<typeof withTeam>[1]) {
  return run(async () => {
    await withTeam(permission, fn, expectedSite);
    revalidatePath("/", "layout");
    return null;
  });
}

export async function revokeInvite(expectedSite: string, id: string) {
  return mutate(expectedSite, "team.invite", async ({ tx, siteId, pending, check }) => {
    const invite = pending.find((i) => i.id === id);
    if (!invite) throw new Error("Einladung nicht gefunden.");
    check(invite);
    await tx.delete(invites).where(and(eq(invites.id, id), eq(invites.siteId, siteId)));
  });
}

export async function changeRole(expectedSite: string, userId: string, value: string) {
  return mutate(expectedSite, "team.assign", async ({ tx, resolve, target, check, memberWhere }) => {
    const member = target(userId);
    const next = resolve(value);
    check({ ...next, extras: member.extras });
    await tx.update(memberships).set(next).where(memberWhere(userId));
  });
}

export async function setExtraPermissions(expectedSite: string, userId: string, permissions: Permission[]) {
  return mutate(expectedSite, "team.grant", async ({ tx, target, check, memberWhere }) => {
    const member = target(userId);
    const extras = checkedPermissions(permissions);
    check({ ...member, extras });
    await tx.update(memberships).set({ extras }).where(memberWhere(userId));
  });
}

export async function removeMember(expectedSite: string, userId: string) {
  return mutate(expectedSite, "team.remove", async ({ tx, target, memberWhere }) => {
    target(userId);
    await tx.delete(memberships).where(memberWhere(userId));
  });
}

export async function saveRole(expectedSite: string, id: string | null, label: string, keys: Permission[]) {
  return mutate(expectedSite, "team.roles", async ({ tx, siteId, roles, checkRoleEdit }) => {
    const name = label.trim().replace(/\s+/g, " ");
    const permissions = checkedPermissions(keys);
    if (!name || name.length > 60) throw new Error("Bitte gib einen Namen mit bis zu 60 Zeichen ein.");
    const same = (s: string) => s.toLowerCase() === name.toLowerCase();
    if (standardRoles.some((r) => same(r) || same(roleLabels[r])) || roles.some((r) => r.id !== id && same(r.name))) {
      throw new Error("Dieser Rollenname ist schon vergeben.");
    }
    checkRoleEdit(id, permissions);
    if (id === null) {
      await tx.insert(siteRoles).values({ siteId, name, permissions });
      return;
    }
    await tx
      .update(siteRoles)
      .set({ name, permissions })
      .where(and(eq(siteRoles.siteId, siteId), eq(siteRoles.id, id)));
  });
}

export async function deleteRole(expectedSite: string, id: string) {
  return mutate(expectedSite, "team.roles", async ({ tx, siteId, check, pending, members }) => {
    check({ role: "viewer", customRoleId: id });
    if ([...members, ...pending].some((m) => m.customRoleId === id)) {
      throw new Error("Weise zuerst eine andere Rolle zu und ziehe offene Einladungen für diese Rolle zurück.");
    }
    await tx.delete(invites).where(and(eq(invites.siteId, siteId), eq(invites.customRoleId, id), lte(invites.expiresAt, new Date())));
    await tx.delete(siteRoles).where(and(eq(siteRoles.siteId, siteId), eq(siteRoles.id, id)));
  });
}

export async function memberActivity(siteId: string, userId: string) {
  return run(async () => {
    const ws = await getWorkspace("team.read");
    if (siteId !== ws.site.id) throw new Error("Website gewechselt.");
    const [member] = await db.select({ email: users.email, since: memberships.createdAt, last: memberships.lastActiveAt })
      .from(memberships).innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.siteId, siteId), eq(memberships.userId, userId)));
    if (!member) throw new Error("Mitglied nicht gefunden.");
    const [history, releases] = await Promise.all([
      git(ws.dir, ["log", "kern/draft", "--fixed-strings", "--regexp-ignore-case", `--author=<${member.email}>`,
        "--max-count=5", "--format=%aI%x09%ae%x09%s", "--", "."]),
      db.select({ at: deploys.createdAt, message: deploys.message }).from(deploys)
        .where(and(eq(deploys.siteId, siteId), eq(deploys.userId, userId), eq(deploys.status, "done"), gte(deploys.createdAt, member.since)))
        .orderBy(desc(deploys.createdAt)).limit(5),
    ]);
    const changes = history.split("\n").flatMap((line) => {
      const [date, email, message] = line.split("\t");
      if (email?.toLowerCase() !== member.email.toLowerCase() || !(Date.parse(date) >= member.since.getTime())) return [];
      return [{ date, message, type: "Gespeichert" }];
    });
    const published = releases.map((r) => ({ date: r.at.toISOString(), message: r.message, type: "Veröffentlicht" }));
    return {
      last: member.last?.toISOString() ?? null,
      entries: [...changes, ...published].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 5),
    };
  });
}
