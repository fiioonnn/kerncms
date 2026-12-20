import "server-only";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { plugins, type PluginManifest } from "@/lib/plugins";
import { DATA_DIR } from "./git";
import { decodePackage, release, slug } from "./plugin-package";

const root = path.join(DATA_DIR,"plugin-store");
export function pluginCatalog(): PluginManifest[] {
  const result = [...plugins];
  if (!existsSync(root)) return result;
  for (const id of readdirSync(root).filter(name=>slug.test(name))) {
    const dir = path.join(root,id);
    const version = readdirSync(dir).filter(name=>release.test(name)).sort((a,b)=>b.localeCompare(a,"en",{numeric:true}))[0];
    if (version) result.push(JSON.parse(readFileSync(path.join(dir,version,"manifest.json"),"utf8")));
  }
  return result;
}

export async function publishPlugin(buffer:Buffer) {
  const {manifest,assets} = await decodePackage(buffer);
  const {id,version} = manifest;
  const dir = path.join(root,id);
  await mkdir(dir,{recursive:true,mode:0o700});
  const current = pluginCatalog().find(p=>p.id===id);
  if (current && current.version.localeCompare(version,"en",{numeric:true})>=0) throw Error("Bitte eine höhere Versionsnummer verwenden.");
  const stage = await mkdtemp(path.join(dir,".upload-"));
  try {
    await writeFile(path.join(stage,"manifest.json"), JSON.stringify(manifest));
    for (const [i,asset] of assets.entries()) await writeFile(path.join(stage,String(i)),asset);
    await rename(stage,path.join(dir,version));
    return manifest;
  } finally { await rm(stage,{force:true,recursive:true}); }
}

export function pluginAsset(id:string,version:string,index:string) {
  if (!slug.test(id) || !release.test(version) || !/^[0-5]$/.test(index)) return null;
  const file = path.join(root,id,version,index);
  return existsSync(file) ? readFileSync(file):null;
}
