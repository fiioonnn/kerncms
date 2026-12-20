import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { readSitemap, saveRobots, validRobots } from "../src/server/sitemap";

test("robots.txt accepts plain text up to 500 KiB", () => {
  assert.equal(validRobots("User-agent: *\nDisallow: /test"),true);
  for (const bad of [null, 1, "a\0b", "ä".repeat(256001)]) assert.equal(validRobots(bad),false);
});

test("edit only the main domain robots file when nginx aliases it and reject symlinks", async t => {
  const dir = await mkdtemp(path.join(tmpdir(),"robots-"));
  t.after(() => rm(dir,{recursive:true,force:true}));
  await mkdir(path.join(dir,"public/sitemaps"),{recursive:true});
  await writeFile(path.join(dir,"public/robots.txt"),"Sitemap: https://example.org/default.xml");
  assert.equal((await readSitemap(dir)).text,"Sitemap: https://example.org/default.xml");
  await writeFile(path.join(dir,"nginx.conf"),"location = /robots.txt { alias /usr/share/nginx/html/sitemaps/robots-main.txt; }");
  const current = await readSitemap(dir);
  const text = "User-agent: *\nAllow: /\nSitemap: https://example.org/main.xml\n";
  await saveRobots(dir,current,text);
  assert.equal((await readSitemap(dir)).text,text);
  assert.equal(await readFile(path.join(dir,"public/robots.txt"),"utf8"),"Sitemap: https://example.org/default.xml");
  await rm(path.join(dir,current.relative));
  await symlink("../robots.txt",path.join(dir,current.relative));
  await assert.rejects(readSitemap(dir));
});
