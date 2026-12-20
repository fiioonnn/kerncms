import type { MediaItem } from "@/lib/kern-types";
import { toast } from "@/components/ui/toast";

export function downloadUrl(name: string) {
  return "/api/media/" + name.split("/").map(encodeURIComponent).join("/") + "?download";
}

export async function downloadZip(items: MediaItem[], folder = "", folders: string[] = []) {
  try {
    const { zipSync } = await import("fflate");
    const files: Record<string, Uint8Array> = Object.create(null);
    const inside = (path: string) => !folder || path === folder || path.startsWith(folder + "/");
    const relative = (path: string) => path.slice(folder.lastIndexOf("/") + 1);
    const safe = (path: string) => path.split("/").map(part => part.replace(/[\\:*?"<>|]/g, "_").replace(/^\.+$/, "_")).join("/");
    for (const path of folders.filter(inside)) files[safe(relative(path)) + "/"] = new Uint8Array();
    for (const item of items.filter(item => inside(item.folder))) {
      const response = await fetch(downloadUrl(item.name));
      if (!response.ok || response.redirected) throw new Error();
      const path = safe(relative([item.folder, item.name].filter(Boolean).join("/")));
      let key = path;
      for (let n = 2; files[key]; n++) key = path.replace(/(\.[^./]+)?$/, " (" + n + ")$1");
      files[key] = new Uint8Array(await response.arrayBuffer());
    }
    const archive = zipSync(files, { level: 0 });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([new Uint8Array(archive)], { type: "application/zip" }));
    link.download = (folder ? safe(relative(folder)) : "Medien") + ".zip";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  } catch {
    toast.error("ZIP-Download fehlgeschlagen");
  }
}
