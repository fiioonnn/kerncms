import { lstat, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { GlobalDef } from "@/lib/kern-types";

const asset = "public/kern-variables.js";
const tag = '<script is:inline src="/kern-variables.js" defer></script>';

async function regular(dir: string, file: string) {
  let current = dir;
  for (const part of file.split("/")) {
    current = path.join(current, part);
    const stat = await lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!stat) return false;
    if (stat.isSymbolicLink()) throw new Error("Variablen können nicht über symbolische Links eingebunden werden.");
  }
  return true;
}

export async function variableRuntimePaths(dir: string) {
  const layouts = "src/layouts";
  const paths = [asset];
  if (!await regular(dir, layouts)) return paths;
  for (const item of await readdir(path.join(dir, layouts), { withFileTypes: true })) {
    if (!item.isFile() || !item.name.endsWith(".astro")) continue;
    const file = layouts + "/" + item.name;
    if (/<\/body\s*>/i.test(await readFile(path.join(dir, file), "utf8"))) paths.push(file);
  }
  return paths;
}

export async function syncVariableRuntime(dir: string, pluginGroups: GlobalDef[]) {
  const [, ...layouts] = await variableRuntimePaths(dir);
  if (!layouts.length || !await regular(dir, "public")) {
    throw new Error("Für dynamische Variablen benötigt die Website ein Astro-Layout mit body und einen public-Ordner.");
  }
  const old = await regular(dir, asset) ? await readFile(path.join(dir, asset), "utf8") : null;
  if (old !== null && !old.startsWith("// kernCMS variables v1\n")) {
    throw new Error("Die Datei kern-variables.js ist bereits belegt.");
  }
  const entries = pluginGroups.flatMap(group => group.fields.flatMap(field => {
    const value = field.default;
    return typeof value === "number" || typeof value === "string" ? [[group.key + "." + field.name, String(value)]] : [];
  }));
  const base = await readFile(path.join(process.cwd(), asset), "utf8");
  const script = base.replace("/* kern-values */ []", () => JSON.stringify(entries));
  const updates = new Map<string, string>();
  if (old !== script) updates.set(asset, script);
  for (const layout of layouts) {
    const source = await readFile(path.join(dir, layout), "utf8");
    if (!source.includes(tag)) updates.set(layout, source.replace(/<\/body\s*>/i, tag + "\n  $&"));
  }
  for (const [file, text] of updates) {
    const target = path.join(dir, file);
    const temp = target + "." + randomUUID();
    await writeFile(temp, text, { flag: "wx" });
    await rename(temp, target);
  }
  return [...updates.keys()];
}
