"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/auth";
import { publishPlugin } from "@/server/plugin-catalog";

export async function uploadPackage(_: unknown, data: FormData) {
  if (!(await requireAdmin()).isSuperAdmin) return { error: "Keine Berechtigung." };
  const file = data.get("package");
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".zip") || !file.size || file.size > 3 * 1024 * 1024) {
    return { error: "Bitte wählen Sie eine ZIP-Datei mit maximal 3 MB." };
  }
  let plugin;
  try {
    plugin = await publishPlugin(Buffer.from(await file.arrayBuffer()));
  } catch (error) {
    return { error: error instanceof Error && !("code" in error) ? error.message : "Das Paket konnte nicht veröffentlicht werden." };
  }
  revalidatePath("/admin/plugins");
  revalidatePath("/settings", "layout");
  return { success: plugin.name + " wurde im Store veröffentlicht." };
}
