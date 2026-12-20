import { unzipSync } from "fflate";
import sharp from "sharp";
import { plugins, type PluginManifest } from "@/lib/plugins";

export const slug = /^[a-z][a-z0-9-]{0,47}$/;
export const release = /^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/;

export async function decodePackage(buffer: Buffer) {
  if (buffer.length > 3 * 1024 * 1024) throw Error("ZIP-Datei zu groß (maximal 3 MB).");
  const names = new Set<string>();
  let total = 0;
  const files = unzipSync(buffer, {filter(entry) {
    const name = entry.name;
    total += entry.originalSize;
    if (names.has(name) || names.size >= 24 || total > 8 * 1024 * 1024 ||
        !/^(?:manifest\.json|(?:[A-Za-z0-9_-]+\/){0,3}(?:[A-Za-z0-9_-]+\.(?:png|webp|jpe?g))?)$/.test(name) ||
        (name.endsWith("/") && entry.originalSize !== 0) || entry.originalSize > (name === "manifest.json" ? 32768 : 3145728))
      throw Error("Ungültige Datei oder Größe im ZIP.");
    names.add(name);
    return !name.endsWith("/");
  }});
  if (!files["manifest.json"]) throw Error("manifest.json fehlt im Hauptverzeichnis.");
  const m = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(files["manifest.json"]));
  const keys = ["id","version","name","description","details","logo","screenshots","title","text","pageSlug","bookingEndpoint"];
  if (!m || typeof m !== "object" || Object.keys(m).some(k => !keys.includes(k))) throw Error("Unbekannte Angaben im Manifest.");
  function field(key:string, max:number) {
    const s = m[key];
    if (typeof s !== "string" || !s.trim() || s.length > max || s.includes("\0")) throw Error("Ungültiges Feld: " + key);
    return s.trim();
  }
  const id = field("id",48), version = field("version",24), name = field("name",80);
  if (!slug.test(id) || Object.hasOwn(Object.prototype,id) || plugins.some(p => p.id === id) || !release.test(version))
    throw Error("Ungültige oder reservierte Plugin-ID oder Version.");
  const title = field("title",150), text = field("text",4000);
  const page = m.pageSlug === undefined ? "" : field("pageSlug",48);
  const endpoint = m.bookingEndpoint === undefined ? undefined : field("bookingEndpoint",48);
  if ((page && !slug.test(page)) || (endpoint && !slug.test(endpoint))) throw Error("Ungültiger Seiten- oder API-Pfad.");
  if (!Array.isArray(m.screenshots) || !m.screenshots.length || m.screenshots.length > 5) throw Error("Bitte 1 bis 5 Screenshots angeben.");
  const assets: Buffer[] = [];
  async function image(file:unknown, size:number) {
    if (typeof file !== "string" || !Object.hasOwn(files,file) || file === "manifest.json") throw Error("Bild fehlt im ZIP.");
    const input = sharp(files[file], {limitInputPixels: 16000000});
    const meta = await input.metadata();
    if (!["png","jpeg","webp"].includes(meta.format) || (meta.pages ?? 1) > 1) throw Error("Nur PNG, JPEG oder WebP erlaubt.");
    assets.push(await input.rotate().resize(size,size,{fit:"inside",withoutEnlargement:true}).webp({quality:88}).toBuffer());
    return "/api/plugin-assets/" + id + "/" + version + "/" + (assets.length-1);
  }
  const logo = await image(m.logo,512);
  const screenshots: string[] = [];
  for (const file of m.screenshots) screenshots.push(await image(file,1920));
  const type = "addon-" + id;
  const fields = [{name:"title",label:"Überschrift",type:"text" as const,default:title},
    {name:"text",label:"Text",type:"textarea" as const,default:text}];
  const manifest: PluginManifest = {
    id, version, name, logo, screenshots, details:field("details",6000),description:field("description",280),
    icon:endpoint ? "calendar":"puzzle", script:"package", endpoint,
    scopes:endpoint ? ["storage"]:[],
    permissions:["Seitenbereich hinzufügen","Website-Variablen bereitstellen",...(page ? ["Seite hinzufügen"]:[]),
      ...(endpoint ? ["JavaScript für Terminanfragen ausführen","Name, E-Mail, Wunschtermin und Nachricht speichern","Terminanfragen im CMS anzeigen"]:[])],
    blocks:[{type,label:name,icon:"Puzzle",description:field("description",280),source:null,fields}],
    variables:[{key:type,label:name,icon:"Puzzle",description:name,path:"",fields}],
    pages:page ? [{path:"/"+page,title,seo:{},blocks:[{id:type,type,title,text}]}]:[],
    recordLabels:endpoint ? plugins.find(p=>p.id==="booking")?.recordLabels:undefined
  };
  return {manifest,assets};
}
