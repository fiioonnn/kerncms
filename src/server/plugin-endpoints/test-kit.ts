import { json, type PublicEndpoint, type PublicHandler } from "./types";

const sendEvent: PublicHandler = ({ request, store }) => {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return json({ ok: false }, 415);
  store({ event: "Test erfolgreich" });
  return json({ ok: true }, 201);
};

export const testEndpoints: PublicEndpoint[] = [
  { path: "status", method: "GET", limit: 30, handle: () => json({ ok: true }) },
  { path: "events", method: "POST", handle: sendEvent },
  { path: "", method: "POST", handle: sendEvent },
];
