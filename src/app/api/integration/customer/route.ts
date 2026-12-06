import { ensureCustomer, handle, parseCustomer } from "@/server/integration";

/** Creates the customer (or finds the one made from the same id) without a website. Safe to repeat. */
export function POST(request: Request) {
  return handle(request, (body) => ensureCustomer(parseCustomer(body.customer)));
}
