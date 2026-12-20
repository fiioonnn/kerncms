import { lstat, readFile, mkdir, rename, writeFile, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { GlobalDef } from "@/lib/kern-types";

export function addSitemapField(globals: GlobalDef[]) {
  const group = globals.find(g => g.key === "site") ?? globals.find(g => g.label === "Allgemein");
  if (!group || group.fields.some(f => f.name === "robotsTxt" || f.name === "sitemapUrl")) return;
  group.robotsSitemap = true;
  group.fields.push(
    { name: "sitemapUrl", type: "text", label: "Sitemap-URL" },
    { name: "robotsTxt", type: "textarea", label: "robots.txt",
      description: "Regeln für Suchmaschinen auf der Hauptdomain. Änderungen gelten nach der Veröffentlichung." },
  );
}

// Never follow a checkout symlink when reading or updating crawler directives.
async function optionalText(dir: string, relative: string) {
  let file = dir;
  for (const part of relative.split("/")) {
    file = path.join(file, part);
    const stat = await lstat(file).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!stat) return null;
    if (stat.isSymbolicLink()) throw Error("Verknüpfungen sind für die Sitemap-Konfiguration nicht zulässig.");
  }
  return readFile(file, "utf8");
}

export async function readSitemap(dir: string) {
  const nginx = await optionalText(dir, "nginx.conf");
  const main = /location\s+=\s+\/robots\.txt\s*\{\s*alias\s+[^;]*\/sitemaps\/robots-main\.txt\s*;/i.test(nginx ?? "");
  const relative = main ? "public/sitemaps/robots-main.txt" : "public/robots.txt";
  const text = await optionalText(dir, relative) ?? "";
  return { relative, text };
}

export function validRobots(text: unknown): text is string {
  return typeof text === "string" && !text.includes("\0") && Buffer.byteLength(text) <= 500 * 1024;
}

export async function saveRobots(dir: string, current: Awaited<ReturnType<typeof readSitemap>>, text: string) {
  if (!validRobots(text)) throw Error("Ungültige robots.txt.");
  const file = path.join(dir, current.relative);
  await mkdir(path.dirname(file), {recursive:true});
  const temp = file + "." + randomUUID();
  await writeFile(temp, text, {flag:"wx"});
  try {
    await rename(temp, file);
  } finally {
    await unlink(temp).catch(() => {});
  }
}
