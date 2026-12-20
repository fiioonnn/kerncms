import { unzipSync } from "fflate";
import sharp from "sharp";
import { plugins, type PluginManifest } from "@/lib/plugins";

export const slug = /^[a-z][a-z0-9-]{0,47}$/;
export const release = /^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/;

const assetPath = /^(?:[A-Za-z0-9_-]+\/){0,3}[A-Za-z0-9_-]+\.(?:png|webp|jpe?g)$/;
const imageSchema = {type:"string", pattern:assetPath.source};
const textSchema = (maxLength:number) => ({type:"string", minLength:1, maxLength});
export const manifestSchema = {
  type:"object", additionalProperties:false,
  required:["id","version","name","description","details","title","text","logo","screenshots"],
  properties:{
    id:{type:"string",pattern:slug.source,not:{enum:[...plugins.map(p=>p.id),...Object.getOwnPropertyNames(Object.prototype)]}},
    version:{type:"string",pattern:release.source},
    name:textSchema(80), description:textSchema(280), details:textSchema(6000),
    title:textSchema(150), text:textSchema(4000), logo:imageSchema,
    screenshots:{type:"array",minItems:1,maxItems:5,items:imageSchema},
    pageSlug:{type:"string",pattern:slug.source},
    bookingEndpoint:{type:"string",pattern:slug.source,description:"Optional built-in booking adapter only. No custom server code."},
  },
};

export function validateManifest(m:unknown) {
  const keys = Object.keys(manifestSchema.properties);
  if (!m || typeof m !== "object" || Object.keys(m).some(k => !keys.includes(k))) throw Error("Unbekannte Angaben im Manifest.");
  const data = m as Record<string,unknown>;
  function field(key:string, max:number) {
    const s = data[key];
    if (typeof s !== "string" || !s.trim() || s.length > max || s.includes("\0")) throw Error("Ungültiges Feld: " + key);
    return s.trim();
  }
  const id = field("id",48), version = field("version",24), name = field("name",80);
  if (!slug.test(id) || Object.hasOwn(Object.prototype,id) || plugins.some(p => p.id === id) || !release.test(version))
    throw Error("Ungültige oder reservierte Plugin-ID oder Version.");
  const title = field("title",150), text = field("text",4000);
  const page = data.pageSlug === undefined ? "" : field("pageSlug",48);
  const endpoint = data.bookingEndpoint === undefined ? undefined : field("bookingEndpoint",48);
  if ((page && !slug.test(page)) || (endpoint && !slug.test(endpoint))) throw Error("Ungültiger Seiten- oder API-Pfad.");
  if (!Array.isArray(data.screenshots) || !data.screenshots.length || data.screenshots.length > 5) throw Error("Bitte 1 bis 5 Screenshots angeben.");
  function pathFor(value:unknown) {
    if (typeof value !== "string" || !assetPath.test(value)) throw Error("Ungültiger Bildpfad.");
    return value;
  }
  return {id,version,name,title,text,page,endpoint,description:field("description",280),details:field("details",6000),
    logo:pathFor(data.logo), screenshots:data.screenshots.map(pathFor)};
}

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
  const {id,version,name,title,text,page,endpoint,description,details,logo:logoPath,screenshots:paths} = validateManifest(m);
  const assets: Buffer[] = [];
  async function image(file:unknown, size:number) {
    if (typeof file !== "string" || !Object.hasOwn(files,file) || file === "manifest.json") throw Error("Bild fehlt im ZIP.");
    const input = sharp(files[file], {limitInputPixels: 16000000});
    const meta = await input.metadata();
    if (!["png","jpeg","webp"].includes(meta.format) || (meta.pages ?? 1) > 1) throw Error("Nur PNG, JPEG oder WebP erlaubt.");
    assets.push(await input.rotate().resize(size,size,{fit:"inside",withoutEnlargement:true}).webp({quality:88}).toBuffer());
    return "/api/plugin-assets/" + id + "/" + version + "/" + (assets.length-1);
  }
  const logo = await image(logoPath,512);
  const screenshots: string[] = [];
  for (const file of paths) screenshots.push(await image(file,1920));
  const type = "addon-" + id;
  const fields = [{name:"title",label:"Überschrift",type:"text" as const,default:title},
    {name:"text",label:"Text",type:"textarea" as const,default:text}];
  const manifest: PluginManifest = {
    id, version, name, logo, screenshots, details,description,
    icon:endpoint ? "calendar":"puzzle", script:"package", endpoint,
    scopes:endpoint ? ["storage"]:[],
    permissions:["Seitenbereich hinzufügen","Website-Variablen bereitstellen",...(page ? ["Seite hinzufügen"]:[]),
      ...(endpoint ? ["JavaScript für Terminanfragen ausführen","Name, E-Mail, Wunschtermin und Nachricht speichern","Terminanfragen im CMS anzeigen"]:[])],
    blocks:[{type,label:name,icon:"Puzzle",description,source:null,fields}],
    variables:[{key:type,label:name,icon:"Puzzle",description:name,path:"",fields}],
    pages:page ? [{path:"/"+page,title,seo:{},blocks:[{id:type,type,title,text}]}]:[],
    recordLabels:endpoint ? plugins.find(p=>p.id==="booking")?.recordLabels:undefined
  };
  return {manifest,assets};
}
