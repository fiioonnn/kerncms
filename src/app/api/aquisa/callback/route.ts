import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { publicUrl } from "@/lib/public-url";
import { completeConnect, CALLBACK_PATH, parsePending, PENDING_COOKIE } from "@/server/aquisa";
import { requireAdmin } from "@/server/auth";

/**
 * Where Aquisa sends the browser back to after an Aquisa administrator approved (or refused). Needs a
 * kerncms admin session like any admin page; answers with a redirect to /admin/aquisa, which says how it went.
 */
export async function GET(request: Request) {
  const user = await requireAdmin();
  const back = (result: "connected" | "denied" | "failed") => {
    const response = NextResponse.redirect(publicUrl(`/admin/aquisa?result=${result}`, request));
    response.cookies.set(PENDING_COOKIE, "", { path: CALLBACK_PATH, maxAge: 0 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  };

  const params = new URL(request.url).searchParams;
  const pending = parsePending((await cookies()).get(PENDING_COOKIE)?.value);
  // Not the answer to a connection started in this browser.
  if (!pending || params.get("state") !== pending.state) return back("failed");
  if (params.get("error")) return back(params.get("error") === "access_denied" ? "denied" : "failed");
  const code = params.get("code");
  if (!code) return back("failed");

  try {
    await completeConnect(pending, code, user.id);
  } catch (error) {
    console.error("[kern] Aquisa:", (error as Error).message);
    return back("failed");
  }
  revalidatePath("/admin/aquisa");
  return back("connected");
}
