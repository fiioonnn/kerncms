import type { KernConfig, RoleName } from "./kern-types";

// Every membership includes reading the website, draft, history and preview.
// The third column is the first built-in role that includes this permission.
export const catalogue = [
  ["pages.create", "Seiten anlegen und duplizieren", "editor", "Seiten"],
  ["pages.edit", "Inhalte und Blöcke bearbeiten", "editor", "Seiten"],
  ["pages.settings", "Titel, Pfad und SEO bearbeiten", "editor", "Seiten"],
  ["pages.delete", "Seiten löschen", "editor", "Seiten"],
  ["entries.create", "Einträge anlegen und duplizieren", "editor", "Sammlungen und Bereiche"],
  ["entries.edit", "Einträge bearbeiten", "editor", "Sammlungen und Bereiche"],
  ["entries.delete", "Einträge löschen", "editor", "Sammlungen und Bereiche"],
  ["collections.style", "Farbe und Symbol ändern", "editor", "Sammlungen und Bereiche"],
  ["globals.edit", "Website-Informationen bearbeiten", "editor", "Sammlungen und Bereiche"],
  ["media.upload", "Hochladen und duplizieren", "editor", "Medien"],
  ["media.edit", "Bilder und Metadaten bearbeiten", "editor", "Medien"],
  ["media.delete", "Medien löschen", "editor", "Medien"],
  ["media.folders", "Ordner verwalten und Dateien verschieben", "editor", "Medien"],
  ["preview.restart", "Vorschau neu starten", "editor", "Entwurf und Veröffentlichung"],
  ["draft.discard", "Ungespeicherte Änderungen verwerfen", "editor", "Entwurf und Veröffentlichung"],
  ["draft.clear", "Alle unveröffentlichten Änderungen verwerfen", "admin", "Entwurf und Veröffentlichung"],
  ["draft.reset", "Entwurf vom Live-Stand neu aufbauen", "admin", "Entwurf und Veröffentlichung"],
  ["history.restore", "Dateiversionen wiederherstellen", "editor", "Entwurf und Veröffentlichung"],
  ["trash.restore", "Aus dem Papierkorb wiederherstellen", "editor", "Entwurf und Veröffentlichung"],
  ["trash.delete", "Endgültig löschen und Papierkorb leeren", "admin", "Entwurf und Veröffentlichung"],
  ["approval.request", "Freigabe anfragen", "editor", "Entwurf und Veröffentlichung"],
  ["publish", "Veröffentlichen ohne Freigabepflicht", "editor", "Entwurf und Veröffentlichung"],
  ["approval.review", "Freigeben und veröffentlichen oder ablehnen", "admin", "Entwurf und Veröffentlichung"],
  ["analytics.read", "Statistiken sehen", "viewer", "Statistiken und Formulare"],
  ["forms.read", "Nachrichten lesen", "editor", "Statistiken und Formulare"],
  ["forms.update", "Lesestatus, Archiv und Spam ändern", "editor", "Statistiken und Formulare"],
  ["forms.delete", "Nachrichten löschen", "editor", "Statistiken und Formulare"],
  ["forms.export", "Nachrichten als CSV exportieren", "editor", "Statistiken und Formulare"],
  ["forms.resend", "Benachrichtigungen erneut versenden", "editor", "Statistiken und Formulare"],
  ["forms.settings", "Empfänger, Antworten und Testversand verwalten", "admin", "Einstellungen"],
  ["settings.general", "Name und Live-Adresse ändern", "admin", "Einstellungen"],
  ["settings.approval", "Freigabepflicht ändern", "admin", "Einstellungen"],
  ["settings.analytics", "Statistiken konfigurieren", "admin", "Einstellungen"],
  ["settings.redirects", "Weiterleitungen bearbeiten", "admin", "Einstellungen"],
  ["settings.schema", "Konfigurationsdatei ansehen", "admin", "Einstellungen"],
  ["settings.repository", "Repository-Details ansehen", "admin", "Einstellungen"],
  ["settings.embed", "Einbindung, Schlüssel und Domains verwalten", "admin", "Einstellungen"],
  ["storage.settings", "Medienspeicher einrichten und testen", "admin", "Einstellungen"],
  ["storage.move", "Medien zwischen Speichern übertragen", "admin", "Einstellungen"],
  ["assistant.use", "Assistent nutzen, sofern zentral freigegeben", "editor", "Assistent"],
  ["team.read", "Mitglieder und Rollen sehen", "viewer", "Team"],
  ["team.invite", "Einladungen versenden und zurückziehen", "admin", "Team"],
  ["team.assign", "Rollen zuweisen", "admin", "Team"],
  ["team.grant", "Individuelle Zusatzrechte vergeben", "admin", "Team"],
  ["team.remove", "Mitglieder entfernen", "admin", "Team"],
  ["team.roles", "Eigene Rollen verwalten", "admin", "Team"],
] as const;

export type Permission = (typeof catalogue)[number][0];
export type Access = { permissions: readonly Permission[] };
export type Assignment = { role: RoleName; customRoleId: string | null; extras?: Permission[] };
export type SiteRole = { id: string; name: string; permissions: Permission[] };
export const standardRoles: RoleName[] = ["owner", "admin", "editor", "viewer"];
export const can = (access: Access, permission: Permission) => access.permissions.includes(permission);

export function checkedPermissions(value: unknown): Permission[] {
  if (!Array.isArray(value) || value.some((key) => !catalogue.some(([p]) => p === key))) {
    throw new Error("Unbekannte Berechtigung.");
  }
  return [...new Set<Permission>(value)];
}

export function effective(member: Assignment, custom?: SiteRole | null): Permission[] {
  const keys = new Set(member.extras);
  if (member.customRoleId !== null) {
    if (!custom || custom.id !== member.customRoleId) return [];
    for (const key of custom.permissions) keys.add(key);
  } else {
    for (const [key, , min] of catalogue) {
      if (standardRoles.indexOf(member.role) <= standardRoles.indexOf(min) && standardRoles.includes(member.role)) keys.add(key);
    }
  }
  if ([...keys].some((key) => key.startsWith("team."))) keys.add("team.read");
  if (["forms.update", "forms.delete", "forms.export", "forms.resend"].some((key) => keys.has(key as Permission))) keys.add("forms.read");
  return catalogue.map(([key]) => key).filter((key) => keys.has(key));
}

// Built-in roles also carry platform-configured assistant thresholds.
// Never promote a custom role to a higher built-in role by comparing keys alone.
export function mayDelegate(actor: Access & { role: RoleName }, role: RoleName, rights: Permission[]) {
  return (
    standardRoles.includes(actor.role) &&
    standardRoles.includes(role) &&
    standardRoles.indexOf(actor.role) <= standardRoles.indexOf(role) &&
    rights.every((key) => can(actor, key))
  );
}

export function mayPublish(access: Access, requireApproval: boolean) {
  return can(access, "publish") && (!requireApproval || can(access, "approval.review"));
}

// One canonical site-relative file, never a Git pathspec or an internal file.
export function mayReadSiteFile(access: Access, file: string) {
  if (typeof file !== "string" || /[\\:*?\x00-\x1f]/.test(file)) return false;
  const parts = file.toLowerCase().split("/");
  if (parts.some((part) => ["", ".", "..", ".git", ".kern-data", "node_modules"].includes(part) || /^\.env(\.|$)/.test(part))) return false;
  return parts.at(-1) !== "kern.config.yaml" || can(access, "settings.schema");
}

// Restoring executable code or changing build commands is a source edit.
// Other roles may restore content in the configured CMS locations only.
export function mayChangeVersion(access: Access & { role: RoleName; config: KernConfig }, file: string, operation: "history.restore" | "draft.discard") {
  if (!can(access, operation) || !mayReadSiteFile(access, file)) return false;
  if (access.role === "owner" || access.role === "admin") return true;
  const { config } = access;
  if (file === config.redirects) return can(access, "settings.redirects");
  if (config.globals.some((g) => g.path === file)) return true;
  if (file.startsWith(config.media.dir + "/")) return true;
  const folder = file.slice(0, file.lastIndexOf("/"));
  return (folder === config.pages.path && file.endsWith(".json")) || config.collections.some((c) => folder === c.path && file.endsWith("." + c.format));
}
