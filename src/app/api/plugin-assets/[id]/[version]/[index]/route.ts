import { requireUser } from "@/server/auth";
import { pluginAsset } from "@/server/plugin-catalog";

export async function GET(_: Request, ctx:{params:Promise<{id:string;version:string;index:string}>}) {
  if (!(await requireUser()).canManagePlugins) return new Response(null,{status:403});
  const {id,version,index} = await ctx.params;
  const bytes = pluginAsset(id,version,index);
  return bytes ? new Response(new Uint8Array(bytes),{headers:{"Content-Type":"image/webp","Cache-Control":"private, no-store"}}) : new Response(null,{status:404});
}
