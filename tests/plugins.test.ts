import test from "node:test";
import assert from "node:assert/strict";
import { plugins, stripPluginContent } from "../src/lib/plugins";

test("Plugin cleanup removes nested plugin sections and exact variables without dropping other content", () => {
  const plugin = plugins.find(p => p.id === "booking")!;
  const keep = { id: "x", type: "text", content: "Vorher {{ booking.title }} {{booking.other}} {{company.title}}" };
  const page = { blocks: [{ ...keep, children: [...plugin.pages[0].blocks, keep] }], settings: { type: "booking-form" } };
  const expected = { ...keep, content: "Vorher  {{booking.other}} {{company.title}}" };
  const result = stripPluginContent(page, plugin);
  assert.deepEqual(result, { blocks: [{ ...expected, children: [expected] }], settings: page.settings });
  assert.deepEqual(stripPluginContent(result, plugin), result);
  assert.equal(page.blocks[0].children.length, 2);
});

test("Catalog IDs and component types are distinct", () => {
  const ids = plugins.map(p => p.id);
  const blocks = plugins.flatMap(p => p.blocks.map(b => b.type));
  assert.equal(ids.length, new Set(ids).size);
  assert.equal(blocks.length, new Set(blocks).size);
  for (const key of [...ids, ...blocks]) assert.match(key, /^[a-z][a-z0-9-]+$/);
});
