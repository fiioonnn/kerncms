import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import postgres from "postgres";

test("0023 erhält Bestandsdaten und verhindert websitefremde oder verwaiste Rollen", { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  const rollback = new Error("rollback");
  try {
    await sql.begin(async (tx) => {
      const schema = "test_roles_" + crypto.randomUUID().replaceAll("-", "");
      await tx.unsafe(`create schema ${schema}`);
      await tx.unsafe(`set local search_path to ${schema}`);
      const migrations = readdirSync("drizzle")
        .filter((f) => /^\d{4}_.*\.sql$/.test(f))
        .sort();
      const migrate = async (file: string) => {
        for (const statement of readFileSync("drizzle/" + file, "utf8")
          .replaceAll('"public".', schema + ".")
          .split("--> statement-breakpoint")) {
          if (statement.trim()) await tx.unsafe(statement);
        }
      };
      for (const f of migrations.filter((f) => f < "0023")) await migrate(f);
      const [a, b] = await tx`insert into sites(key, name, repo_path) values ('a','a','a'), ('b','b','b') returning id`;
      const [user] = await tx`insert into users(name,email) values ('Test','mail@example.org') returning id`;
      await tx`insert into memberships(site_id,user_id,role) values (${a.id},${user.id},'owner')`;
      await tx`insert into invites(id,site_id,email,expires_at) values ('i',${b.id},'a@example.org',now())`;
      await migrate("0023_site_roles.sql");
      const [member] = await tx`select * from memberships`;
      assert.equal(member.role, "owner");
      assert.deepEqual(member.extras, []);
      assert.equal(member.custom_role_id, null);
      const [role] = await tx`insert into site_roles(site_id,name) values (${b.id},'Presse'), (${a.id},'Presse') returning id`;
      await assert.rejects(
        tx.savepoint((t) => t`update memberships set role='viewer', custom_role_id=${role.id}`),
        { code: "23503" },
      );
      await assert.rejects(
        tx.savepoint((t) => t`insert into site_roles(site_id,name) values (${b.id},'presse')`),
        { code: "23505" },
      );
      await assert.rejects(
        tx.savepoint((t) => t`update invites set role='owner', custom_role_id=${role.id}`),
        { code: "23514" },
      );
      await tx`update invites set role='viewer', custom_role_id=${role.id}`;
      await assert.rejects(
        tx.savepoint((t) => t`delete from site_roles where site_id=${b.id}`),
        { code: "23503" },
      );
      // A person can be an owner on A and have only one additional grant on B.
      await tx`insert into memberships(site_id,user_id,role,custom_role_id,extras)
               values (${b.id},${user.id},'viewer',${role.id},'["media.upload"]')`;
      const rows = await tx`select role,extras from memberships where user_id=${user.id} order by role::text`;
      assert.deepEqual(rows[0], { role: "owner", extras: [] });
      assert.deepEqual(rows[1], { role: "viewer", extras: ["media.upload"] });
      await assert.rejects(tx.savepoint(t => t`update memberships set role='admin' where site_id=${b.id}`), { code: "23514" });
      await tx`delete from sites where id=${b.id}`;
      const [remaining] = await tx`select count(*)::int as count from memberships where user_id=${user.id}`;
      assert.equal(remaining.count, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  } finally {
    await sql.end();
  }
});
