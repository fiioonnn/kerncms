import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { systemVariables } from "../src/lib/system-variables";

test("Every system variable resolves in text, without exposing query strings or changing code", async () => {
  const script = await readFile("public/kern-variables.js", "utf8");
  const nodes = systemVariables.fields.map(field => ({
    data: "{{system." + field.name + "}}", isConnected: true, parentElement: { closest: (): boolean => false },
  }));
  nodes.push({data: "{{system.date}}", isConnected: true, parentElement: { closest: () => true }});
  const document = {
    documentElement: { lang: "de" }, body: {}, addEventListener() {},
    createTreeWalker() {
      const cursor = nodes.values();
      return { nextNode: () => cursor.next().value };
    },
  };
  runInNewContext(script, {
    document, window: {}, NodeFilter: { SHOW_TEXT: 4 }, navigator: { language: "de-AT" },
    location: new URL("https://example.org/test?token=private#hidden"), setTimeout() {},
  });
  assert.equal(nodes.pop()?.data, "{{system.date}}");
  for (const node of nodes) assert(node.data && !node.data.includes("{{"));
  assert.equal(nodes[6].data, "Österreich");
  assert.equal(nodes[7].data, "https://example.org/test");
});
