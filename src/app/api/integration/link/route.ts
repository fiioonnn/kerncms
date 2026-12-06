import { handle, linkSite, parseCustomer, parseSiteRef } from "@/server/integration";

/** Creates the customer (or uses an existing one) and connects its website. Safe to repeat. */
export function POST(request: Request) {
  return handle(request, (body) => linkSite(parseCustomer(body.customer), parseSiteRef(body)));
}
