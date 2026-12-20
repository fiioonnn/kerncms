export type PublicHandler = (ctx: {
  request: Request;
  store: (data: Record<string, string>) => void;
}) => Response | Promise<Response>;

export type PublicEndpoint = {
  path: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  handle: PublicHandler;
  /** A shared quota prevents legacy URLs from doubling the limit. */
  limit?: number;
};

export function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}
