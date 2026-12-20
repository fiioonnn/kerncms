import test from "node:test";
import assert from "node:assert/strict";
import { resolveEndpoints } from "../src/server/plugin-endpoints";

test("Plugin routes stay within their namespace and preserve published URLs", async () => {
  for (const [id, path] of [["booking", "requests"], ["test-kit", "events"]]) {
    const [endpoint] = resolveEndpoints(id, [path]);
    assert.equal(endpoint.method, "POST");
    assert.equal(endpoint.handle, resolveEndpoints(id, [])[0].handle);
  }
  assert.deepEqual(resolveEndpoints("booking", ["events"]), []);
  assert.deepEqual(resolveEndpoints("test-kit", ["../booking"]), []);
  assert.deepEqual(resolveEndpoints("unknown", []), []);
  const [status] = resolveEndpoints("test-kit", ["status"]);
  assert.equal(status.method, "GET");
  const response = await status.handle({request: new Request("https://example.org"), store: () => assert.fail()});
  assert.deepEqual(await response.json(), { ok: true });
});

test("Plugin submissions validate before writing to scoped storage", async () => {
  const saved: Record<string,string>[] = [];
  const store = (data: Record<string,string>) => saved.push(data);
  const post = (body?: string) => new Request("https://example.org", { method: "POST", headers: {"content-type": "application/json"}, body });
  const [booking] = resolveEndpoints("booking", ["requests"]);
  assert.equal((await booking.handle({request:post("{}"), store})).status, 422);
  assert.equal(saved.length, 0);
  const data = { name:"Test", email:"test@example.org", date:"2099-01-01", message:"Test" };
  assert.equal((await booking.handle({request:post(JSON.stringify(data)), store})).status, 201);
  const [event] = resolveEndpoints("test-kit", ["events"]);
  assert.equal((await event.handle({request:post(), store})).status, 201);
  assert.deepEqual(saved, [data, {event:"Test erfolgreich"}]);
});
