import assert from "node:assert/strict";
import test from "node:test";
import { canOpenPlugin } from "../src/lib/plugin-access";
import { searchableSettings, settingsHref, settingsSections } from "../src/app/(app)/settings/sections";
import { allNavItems, navigation, showNavItem, websiteItem, websiteItems } from "../src/components/layout/nav";
import { effective, type Assignment, type Permission } from "../src/lib/permissions";

function access(role: Assignment["role"], extras: Permission[] = []) {
  return { role, user: { isAdmin: false }, permissions: effective({ role, customRoleId: null, extras }), assistantPage: false };
}

test("Medien bearbeiten erlaubt keine Speicherverwaltung", () => {
  const editor = access("editor");
  assert(editor.permissions.includes("media.edit"));
  assert.deepEqual(settingsSections(editor), ["profile", "team"]);
  assert.deepEqual(settingsSections(access("editor", ["storage.settings"])), ["profile", "team", "media"]);
  assert.deepEqual(settingsSections(access("editor", ["settings.analytics"])), ["general", "profile", "team"]);
  assert(settingsSections(access("admin")).includes("media"));
});

test("Team ist Teil der Einstellungen und nur mit Leserecht auffindbar", () => {
  const team = allNavItems.find((item) => item.label === "Team")!;
  assert.equal(team.href, "/settings?tab=team");
  assert(!navigation.some((item) => item.label === "Team"));
  assert(showNavItem(team, access("viewer")));
  const custom = { ...access("viewer"), permissions: [] };
  assert(!showNavItem(team, custom));
  assert.deepEqual(settingsSections(custom), ["profile"]);
});

test("Website-Unterpunkte bleiben über bisherige Links erreichbar", () => {
  assert(!navigation.some(({ href }) => href === "/pages"));
  assert.equal(websiteItems[0].href, "/pages");
  assert.equal(websiteItem(undefined).label, "Informationen");
  assert.equal(websiteItem("trash").label, "Papierkorb");
  assert.equal(websiteItem("history").label, "Verlauf");
  assert(!allNavItems.some(({ href }) => href === "/analytics"));
  assert(!showNavItem(allNavItems.find(({ href }) => href === "/forms")!, access("viewer")));
});

test("Alle freigegebenen Einstellungen besitzen eigene Karten und Suchziele", () => {
  const visible = settingsSections({ ...access("owner"), user: { isAdmin: true, canManagePlugins: true } });
  assert.equal(visible.length, 11);
  assert.equal(new Set(visible.map(settingsHref)).size, visible.length);
  assert.equal(settingsHref("general"), "/settings?tab=general");
  assert.equal(settingsHref("repository"), "/settings?tab=repository");
  const results = searchableSettings({ ...access("editor"), config: { forms: [] } });
  assert(results.length > 1 && results.every(item => item.value.startsWith("/settings?tab=team") || item.value.startsWith("/settings?tab=profile")));
});

test("Einzeltreffer beachten Rechte und Antwortfelder je Formular", () => {
  const config = { forms: [
    { key: "kontakt", label: "Kontakt", fields: [{ type: "email" }] },
    { key: "survey", label: "Umfrage", fields: [] },
  ] };
  const links = searchableSettings({ ...access("editor", ["forms.settings", "settings.analytics"]), config });
  const targets = links.map(item => item.value);
  assert(targets.includes("/settings?tab=forms#reply-body-kontakt"));
  assert(!targets.includes("/settings?tab=forms#reply-body-survey"));
  assert(targets.includes("/settings?tab=general#personal"));
  assert(!targets.includes("/settings?tab=general#live-url"));
  assert(!targets.some(target => target.includes("s3-")));
  assert.equal(new Set(targets).size, targets.length);
});


test("Nur das separate Plugin-Recht schaltet den Store und die Suche frei", () => {
  for (const role of ["viewer", "editor", "admin", "owner"] as const) {
    for (const manage of [true, false]) {
      const ctx = { ...access(role), user: { isAdmin: false, canManagePlugins: manage }, config: { forms: [] } };
      assert.equal(settingsSections(ctx).includes("plugins"), manage);
      assert.equal(searchableSettings(ctx).some(item => item.value === "/settings?tab=plugins#plugin-store"), manage);
      assert.equal(canOpenPlugin(ctx, "test-kit"), manage && (role === "admin" || role === "owner"));
      assert.equal(canOpenPlugin(ctx, "booking"), manage && role !== "viewer");
      assert.equal(canOpenPlugin({ ...ctx, customRoleId: "custom" }, "test-kit"), false);
    }
  }
});
