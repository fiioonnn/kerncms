import { json, type PublicEndpoint, type PublicHandler } from "./types";

const submit: PublicHandler = async ({ request, store }) => {
  if (!request.headers.get("content-type")?.startsWith("application/json") || !request.body) return json({ ok: false }, 415);
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  let data: unknown;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        return json({ ok: false }, 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    data = JSON.parse(text + decoder.decode());
  } catch {
    return json({ ok: false }, 400);
  }
  if (!data || typeof data !== "object") return json({ ok: false }, 422);
  const { name, email, date, message = "" } = data as Record<string, unknown>;
  if (typeof name !== "string" || !name.trim() || name.length > 120 ||
      typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date || date < new Date().toISOString().slice(0, 10) ||
      typeof message !== "string" || message.length > 1000) return json({ ok: false }, 422);
  store({ name: name.trim(), email, date, message: message.trim() });
  return json({ ok: true }, 201);
};

export const bookingEndpoints: PublicEndpoint[] = [
  { path: "requests", method: "POST", handle: submit },
  { path: "", method: "POST", handle: submit },
];
