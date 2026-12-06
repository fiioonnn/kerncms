import { handle, integrationStatus } from "@/server/integration";

/** GitHub App state for the integration: is it set up, and which accounts it is installed on. */
export function GET(request: Request) {
  return handle(request, () => integrationStatus(), false);
}
