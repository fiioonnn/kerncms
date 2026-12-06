import { handle, inspectSite, parseSiteRef } from "@/server/integration";

/** Reads kern.config.yaml of a repository folder before anything is connected. */
export function POST(request: Request) {
  return handle(request, (body) => inspectSite(parseSiteRef(body)));
}
