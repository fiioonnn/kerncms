import { can, type Access } from "@/lib/permissions";
import type { RoleName } from "@/lib/kern-types";

export type Section = "profile" | "general" | "team" | "forms" | "redirects" | "media" | "embed" | "schema" | "repository" | "plugins" | "danger";

/** The same list controls navigation, the default section and direct links. */
export function settingsSections(ctx: Access & { customRoleId?: string | null; role: RoleName; user: { isAdmin: boolean; canManagePlugins?: boolean } }) {
  const visible: Section[] = [];
  if (can(ctx, "settings.general") || can(ctx, "settings.approval") || can(ctx, "settings.analytics")) visible.push("general");
  visible.push("profile");
  if (can(ctx, "team.read")) visible.push("team");
  if (can(ctx, "forms.settings")) visible.push("forms");
  if (can(ctx, "settings.redirects")) visible.push("redirects");
  if (can(ctx, "storage.settings") || can(ctx, "storage.move")) visible.push("media");
  if (can(ctx, "settings.embed")) visible.push("embed");
  if (can(ctx, "settings.schema")) visible.push("schema");
  if (can(ctx, "settings.repository")) visible.push("repository");
  if (ctx.user.canManagePlugins) visible.push("plugins");
  if (can(ctx, "draft.clear") || ctx.user.isAdmin) visible.push("danger");
  return visible;
}

export const sectionLabels = {
  general: "Allgemein",
  profile: "Profil",
  team: "Team",
  forms: "Formulare",
  redirects: "Weiterleitungen",
  media: "Medienspeicher",
  embed: "Einbindung",
  schema: "Schema",
  repository: "Repository",
  plugins: "Plugins",
  danger: "Gefahrenzone",
} satisfies Record<Section, string>;

export function isAdvanced(id: Section) {
  return ["media", "embed", "schema", "repository", "danger"].includes(id);
}

export function settingsHref(id: Section) {
  return `/settings?tab=${id}`;
}

export function searchableSettings(ctx: Parameters<typeof settingsSections>[0] & {
  config: { forms: { key: string; label: string; fields: { type: string }[] }[]; redirects?: string | null };
  site?: { source: string };
  canLeave?: boolean;
}) {
  const visible = settingsSections(ctx);
  const links: { label: string; value: string; keywords: string; hint?: string }[] =
    visible.map(id => ({ label: sectionLabels[id], value: settingsHref(id), keywords: isAdvanced(id) ? "Erweitert" : "" }));
  function add(id: Section, anchor: string, label: string, keywords = "", hint: string = sectionLabels[id]) {
    if (visible.includes(id)) links.push({ label, value: settingsHref(id) + "#" + encodeURIComponent(anchor), keywords, hint });
  }
  if (can(ctx, "settings.general")) {
    add("general", "website-name", "Name der Website", "Seitentitel");
    add("general", "live-url", "Live-Adresse", "URL Domain");
  }
  if (can(ctx, "settings.approval")) add("general", "approval", "Freigabe erforderlich", "Veröffentlichung");
  if (can(ctx, "settings.analytics")) {
    add("general", "analytics", "Besucherstatistik erfassen", "Analytics Tracking Klicks Seitenaufrufe");
    add("general", "personal", "Personenbezogene Statistik", "Wiederkehrende Besucher Kennung");
  }
  add("plugins", "plugin-store", "Plugin-Store", "Erweiterungen installieren Berechtigungen deinstallieren");
  add("profile", "profile-name", "Dein Name", "Anzeigename Benutzername persönliche Angaben");
  add("profile", "profile-email", "Deine E-Mail-Adresse", "Anmeldecode Login");
  add("profile", "passkeys", "Passkeys", "Anmeldung Fingerabdruck Face ID Sicherheit PIN");
  add("profile", "notifications", "Benachrichtigungen", "Freigaben Formulare Veröffentlichungen Team");
  add("profile", "sessions", "Aktive Sitzungen", "Geräte abmelden");
  add("profile", "apps", "Verbundene Apps", "OAuth Connector");
  add("profile", "delete-account", "Konto löschen", "Account");
  add("team", "members", "Mitglieder", "Team verwalten");
  add("team", "roles", "Rollen und Rechte", "Berechtigungen Standardrollen");
  if (can(ctx, "team.invite")) add("team", "invite", "Mitglied einladen", "Einladungen");
  if (can(ctx, "team.roles")) add("team", "custom-roles", "Eigene Rollen", "Neue Rolle erstellen");
  if (can(ctx, "team.assign")) add("team", "assign", "Rolle ändern");
  if (can(ctx, "team.grant")) add("team", "grant", "Persönliche Zusatzrechte", "Berechtigungen");
  if (can(ctx, "team.remove")) add("team", "remove", "Mitglied entfernen");
  for (const form of ctx.config.forms) {
    const field = (key: string, label: string, keywords = "") =>
      add("forms", key + "-" + form.key, label, keywords, "Formulare · " + form.label);
    field("form", "E-Mail-Benachrichtigungen", "Per E-Mail benachrichtigen");
    field("recipients", "Empfänger", "E-Mail Adressen");
    field("subject", "Betreff der Benachrichtigung", "Platzhalter");
    field("test", "Testmail senden", "Absender");
    if (form.fields.some(f => f.type === "email")) {
      field("reply-subject", "Antwortvorlage – Betreff", "Platzhalter");
      field("reply-body", "Antwortvorlage – Nachricht", "Text Vorschau");
    }
  }
  if (ctx.config.redirects) {
    add("redirects", "new-redirect", "Neue Weiterleitung", "Von Nach Typ 301 302 Redirect URL");
    add("redirects", "edit-redirect", "Weiterleitungen bearbeiten", "löschen suchen");
  }
  if (can(ctx, "storage.settings")) {
    add("media", "storage", "Speicherort", "Repository kernCMS S3 Bilder");
    for (const [key,label] of Object.entries({
      credentials: "Zugangsdaten", endpoint: "Endpunkt", region: "Region", bucket: "Bucket",
      accessKeyId: "Access Key", secretAccessKey: "Secret Key", publicUrl: "Öffentliche Adresse",
      prefix: "Ordner", style: "Path-Style-Adressen", test: "Verbindung testen", save: "Zugangsdaten speichern", remove: "Speicher entfernen",
    })) add("media", "s3-" + key, "S3 – " + label, "AWS MinIO R2 " + key);
  }
  if (can(ctx, "storage.move")) add("media", "move-media", "Medien verschieben", "Ziel Dateien migrieren");
  add("embed", "connection", "Verbindung", "In die Website eintragen aktualisieren");
  add("embed", "public-key", "Öffentlicher Schlüssel", "neu erzeugen kopieren API Key");
  add("embed", "env", "Umgebungsvariablen", "ENV");
  add("embed", "env-url", "PUBLIC_KERN_URL", "Umgebungsvariable CMS-Adresse");
  add("embed", "env-site", "PUBLIC_KERN_SITE", "Umgebungsvariable Website");
  add("embed", "domain", "Erlaubte Domain");
  add("embed", "domains", "Weitere Domains", "Staging hinzufügen entfernen");
  add("schema", "schema", "Website-Schema", "Konfiguration YAML Bausteine Sammlungen Informationen Formulare");
  add("repository", "source", ctx.site?.source === "local" ? "Lokaler Ordner" : "GitHub-Repository", "Git Pfad");
  add("repository", "restore-version", "Version wiederherstellen", "Zurücksetzen Verlauf Git Entwurf");
  add("repository", "branches", "Branches", "Entwurf Live Git");
  if (can(ctx, "draft.clear")) add("danger", "discard", "Alle Änderungen verwerfen", "Entwurf zurücksetzen");
  if (ctx.user.isAdmin) add("danger", "disconnect", "Website trennen", "entfernen löschen");
  if (ctx.canLeave) links.push({ label: "Website verlassen", value: settingsHref("profile") + "#leave", keywords: "Mitgliedschaft" });
  return links;
}

export function followSettingAnchor(href: string) {
  const [page, hash] = href.split("#");
  if (!hash || !page.startsWith("/settings") || page !== location.pathname + location.search) return false;
  if (location.hash === "#" + hash) window.dispatchEvent(new Event("kern:setting"));
  else location.hash = hash;
  return true;
}
