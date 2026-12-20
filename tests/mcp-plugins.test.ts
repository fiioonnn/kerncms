import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { unzipSync } from "fflate";
import { packageTools } from "../src/server/mcp-plugins";

const manifest = {
  id: "hinweis", name: "Hinweis", version: "1.0.0", description: "Kurz", details: "Lang",
  title: "Titel", text: "Hinweistext", logo: "logo.png", screenshots: ["bilder/1.png"], pageSlug: "hinweis",
};

test("MCP builds installable packages with the original manifest and real images", async () => {
  const logo = await sharp({ create: { width: 20, height: 20, channels: 3, background: "blue" } }).png().toBuffer();
  const assets = { "logo.png": logo.toString("base64"), "bilder/1.png": logo.toString("base64") };
  const check = packageTools.find(t => t.name === "validate_plugin_manifest")!.execute;
  const build = packageTools.find(t => t.name === "build_plugin_zip")!.execute;
  const inspect = packageTools.find(t => t.name === "validate_plugin_zip")!.execute;
  const result = await check({ manifest });
  assert.ok("assets" in result);
  assert.deepEqual(result.assets, Object.keys(assets));
  const pkg = await build({ manifest, assets });
  assert.ok("zipBase64" in pkg);
  const { zipBase64, filename, ...summary } = pkg;
  assert.equal(filename,"hinweis-1.0.0.zip");
  assert.deepEqual(await inspect({zipBase64}),summary);
  assert.deepEqual(summary.pages,["/hinweis"]);
  const files = unzipSync(Buffer.from(zipBase64,"base64"));
  assert.deepEqual(JSON.parse(Buffer.from(files["manifest.json"]).toString()),manifest);
  assert.deepEqual(Buffer.from(files["logo.png"]),logo);
  await assert.rejects(check({manifest:{...manifest, script:"unknown"}}));
  await assert.rejects(check({manifest:{...manifest, logo:"../logo.png"}}));
  await assert.rejects(build({manifest,assets:{}}));
  await assert.rejects(build({manifest,assets:{...assets,"logo.png":"AAAA"}}));
  await assert.rejects(inspect({zipBase64:"not a zip"}));
});
