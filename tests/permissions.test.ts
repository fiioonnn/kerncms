import assert from "node:assert/strict";
import test from "node:test";
import { teamPolicy } from "../src/server/team-policy";
import { mayUseTool } from "../src/server/assistant/tool-access";
import type { KernConfig } from "../src/lib/kern-types";
import {
  mayChangeVersion,
  mayReadSiteFile,
  catalogue,
  checkedPermissions,
  effective,
  mayDelegate,
  mayPublish,
  type Assignment,
  type Permission,
} from "../src/lib/permissions";

const actor = (role: Assignment["role"], extras: Permission[] = []) => ({
  role,
  permissions: effective({ role, customRoleId: null, extras }),
});

test("Standardrollen und Freigabepflicht", () => {
  const editor = actor("editor");
  assert(!actor("viewer").permissions.includes("forms.read"));
  assert(editor.permissions.includes("pages.edit"));
  assert(!editor.permissions.includes("team.grant"));
  assert(mayPublish(editor, false));
  assert(!mayPublish(editor, true));
  assert(mayPublish(actor("admin"), true));
  assert(!mayPublish(actor("viewer", ["approval.request"]), false));
  assert.equal(actor("owner").permissions.length, catalogue.length);
});

test("Zusatzrechte und Leserechte bleiben auf die Zuweisung begrenzt", () => {
  const m: Assignment = { role: "viewer", customRoleId: "a", extras: ["forms.export", "team.invite"] };
  const role = { id: "a", name: "Fotos", permissions: checkedPermissions(["media.upload"]) };
  assert.deepEqual(effective(m, role), ["media.upload", "forms.read", "forms.export", "team.read", "team.invite"]);
  assert.deepEqual(effective({ ...m, extras: [] }, role), ["media.upload"]);
  assert.deepEqual(effective(m, { ...role, id: "b" }), []);
  assert.deepEqual(effective(m), []);
});

test("Keine unbekannten oder plattformweiten Rechte", () => {
  for (const bad of [null, {}, "team.roles", ["isAdmin"], ["owner"], ["__proto__"], ["pages.edit", 1]]) {
    assert.throws(() => checkedPermissions(bad));
  }
  assert.deepEqual(checkedPermissions(["pages.edit", "pages.edit"]), ["pages.edit"]);
});

test("Delegation schützt Inhaber und die zentrale Rollenschwelle", () => {
  assert(!mayDelegate(actor("admin"), "owner", actor("owner").permissions));
  assert(mayDelegate(actor("owner"), "owner", actor("owner").permissions));
  assert(!mayDelegate(actor("viewer", ["team.grant"]), "viewer", ["pages.edit"]));
  assert(!mayDelegate(actor("viewer", actor("admin").permissions), "admin", actor("admin").permissions));
  assert(mayDelegate(actor("editor", ["team.assign"]), "viewer", ["pages.create"]));
});

const manager = { id: "manager", isAdmin: false };
const members = [
  { userId: "owner", role: "owner" as const, customRoleId: null },
  { userId: manager.id, role: "viewer" as const, customRoleId: "limited" },
  { userId: "author", role: "viewer" as const, customRoleId: "articles", extras: checkedPermissions(["media.upload"]) },
];
const roles = [
  { id: "limited", name: "Team", permissions: checkedPermissions(["team.roles", "team.grant", "team.assign", "pages.create"]) },
  { id: "articles", name: "Artikel", permissions: checkedPermissions(["pages.create"]) },
];

test("Keine Selbstzuweisung, fremde Rollen, höher privilegierte Zielkonten oder Rollenänderungen durch die Hintertür", () => {
  const policy = teamPolicy(manager, "team.assign", members, roles);
  assert.throws(() => policy.target(manager.id));
  assert.throws(() => policy.target("owner"));
  assert.throws(() => policy.target("author")); // Zusatzrecht fehlt dem Verwalter
  assert.throws(() => policy.resolve("admin"));
  assert.throws(() => policy.resolve("other-site"));
  assert.deepEqual(policy.resolve("articles"), { role: "viewer", customRoleId: "articles" });
  assert.throws(() => teamPolicy(manager, "team.remove", members, roles));
  const edit = teamPolicy(manager, "team.roles", members, roles);
  assert.throws(() => edit.checkRoleEdit("limited", []));
  assert.throws(() => edit.checkRoleEdit("articles", []));
  assert.throws(() => edit.checkRoleEdit(null, ["publish"]));
  assert.doesNotThrow(() => edit.checkRoleEdit(null, ["pages.create"]));
});

test("Letzter Inhaber und explizite Plattform-Mitgliedschaften bleiben geschützt", () => {
  const owner = { id: "owner", isAdmin: false };
  assert.throws(() => teamPolicy(owner, "leave", members, roles).target(owner.id));
  assert.throws(() => teamPolicy({ ...manager, isAdmin: true }, "team.remove", members, roles));
  assert.throws(() => teamPolicy({ id: "foreign", isAdmin: false }, "team.grant", members, roles));
  const platform = teamPolicy({ id: "agency", isAdmin: true }, "team.remove", members, roles);
  assert.throws(() => platform.target(owner.id));
  assert.equal(platform.target(manager.id).userId, manager.id);
});

test("Austritt ist nur für die eigene Mitgliedschaft zulässig", () => {
  const policy = teamPolicy(manager, "leave", members, roles);
  assert.throws(() => policy.target("author"));
  assert.equal(policy.target(manager.id).userId, manager.id);
});

test("Assistent gibt nur passende Werkzeuge frei und berücksichtigt die Freigabepflicht", () => {
  const ctx = { ...actor("viewer", ["assistant.use", "pages.edit", "publish"]), site: { requireApproval: true } };
  assert(mayUseTool(ctx, "save_page_blocks"));
  assert(mayUseTool(ctx, "site_overview"));
  for (const tool of ["create_page", "publish", "review_approval", "team", "write_file", "list_form_submissions", "validate_config", "unknown", "toString"]) {
    assert(!mayUseTool(ctx, tool), tool);
  }
  assert(mayUseTool({ ...ctx, site: { requireApproval: false } }, "publish"));
  assert(!mayUseTool({ ...ctx, ...actor("viewer", actor("admin").permissions) }, "edit_file"));
  assert(mayUseTool({ ...ctx, ...actor("admin") }, "edit_file"));
});

test("Verlauf und Assistent schützen interne Dateien, Konfiguration und Quellcode", () => {
  const config = {
    pages: { path: "pages" },
    globals: [],
    collections: [],
    media: { dir: "public/media" },
    redirects: "redirects.json",
  } as unknown as KernConfig;
  const ctx = { ...actor("editor"), config };
  for (const file of [
    "../fremd",
    "pages/../kern.config.yaml",
    ".git/config",
    "/etc/passwd",
    "src/.env.local",
    ":/",
    "pages/*",
    "node_modules/p",
    "KERN.CONFIG.YAML",
  ]) {
    assert(!mayReadSiteFile(ctx, file), file);
  }
  assert(mayReadSiteFile(actor("admin"), "kern.config.yaml"));
  assert(mayChangeVersion(ctx, "pages/test.json", "history.restore"));
  assert(!mayChangeVersion(ctx, "redirects.json", "history.restore"));
  assert(!mayChangeVersion(ctx, "src/index.ts", "draft.discard"));
  assert(!mayChangeVersion({ ...ctx, ...actor("viewer") }, "pages/test.json", "history.restore"));
});

test("Einladungen erlauben gleiche und niedrigere Rollen, keine höheren", () => {
  for (const role of ["admin", "owner"] as const) {
    const policy = teamPolicy({ id: "me", isAdmin: false }, "team.invite", [{ userId: "me", role, customRoleId: null }], []);
    assert.equal(policy.resolve(role).role, role);
    assert.equal(policy.resolve("editor").role, "editor");
    if (role === "admin") assert.throws(() => policy.resolve("owner"));
  }
});
