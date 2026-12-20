import { bookingEndpoints } from "./booking";
import { testEndpoints } from "./test-kit";
import type { PublicEndpoint } from "./types";

const endpoints = new Map<string, PublicEndpoint[]>([
  ["booking", bookingEndpoints],
  ["test-kit", testEndpoints],
]);

export function resolveEndpoints(id: string, parts: string[], bookingPath?:string) {
  if (parts.some(part => !/^[a-zA-Z0-9_-]+$/.test(part))) return [];
  if (bookingPath && parts.length === 1 && parts[0] === bookingPath) return [{ ...bookingEndpoints[0], path: bookingPath }];
  return endpoints.get(id)?.filter(route => route.path === parts.join("/")) ?? [];
}
