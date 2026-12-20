import { zipSync } from "fflate";
import { decodePackage, manifestSchema, validateManifest } from "./plugin-package";

const limit = 3 * 1024 * 1024;
const base64 = { type: "string", minLength: 4, maxLength: 4 * 1024 * 1024, description: "Raw Base64, without a data URL prefix" };

function bytes(value: unknown) {
  if (typeof value !== "string" || !value || value.length > base64.maxLength || value.length % 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw Error("Ungültige Base64-Daten oder Datei größer als 3 MB.");
  return Buffer.from(value, "base64");
}

function check(input: unknown) {
  const valid = validateManifest(input);
  const data = Buffer.from(JSON.stringify(input));
  if (data.length > 32768) throw Error("manifest.json darf maximal 32 KB groß sein.");
  const paths = [...new Set([valid.logo, ...valid.screenshots])];
  return { data, paths, filename: valid.id + "-" + valid.version + ".zip" };
}

async function inspect(zip: Buffer) {
  const { manifest: p } = await decodePackage(zip);
  return {
    valid: true, id: p.id, version: p.version, name: p.name, bytes: zip.length,
    permissions: p.permissions, scopes: p.scopes, pages: p.pages.map(page => page.path),
    blocks: p.blocks.map(block => block.type),
    variables: p.variables.flatMap(g => g.fields.map(f => "{{" + g.key + "." + f.name + "}}")),
    endpoints: p.endpoint ? ["POST /api/public/{site}/plugins/" + p.id + "/" + p.endpoint] : [],
    screenshots: p.screenshots?.length,
  };
}

type Args = Record<string, unknown>;
export const packageTools = [
  {
    name: "validate_plugin_manifest", title: "Plugin-Manifest prüfen",
    description: "Validate manifest.json for a kerncms ZIP and list the required asset paths. Does not check images, store versions or site conflicts.",
    inputSchema: { type: "object", properties: { manifest: manifestSchema }, required: ["manifest"], additionalProperties: false },
    async execute(args: Args) {
      const { paths, filename } = check(args.manifest);
      return { valid: true, filename, assets: paths };
    },
  },
  {
    name: "validate_plugin_zip", title: "Plugin-ZIP prüfen",
    description: "Validate an existing archive with the actual admin importer. Returns permissions and generated contributions. Does not install or publish.",
    inputSchema: { type: "object", properties: { zipBase64: base64 }, required: ["zipBase64"], additionalProperties: false },
    async execute(args: Args) { return inspect(bytes(args.zipBase64)); },
  },
  {
    name: "build_plugin_zip", title: "Plugin-ZIP erstellen",
    description: "Build and verify a kerncms plugin ZIP in memory. Map each manifest image path to its raw Base64 contents. Returns filename and zipBase64. No upload or installation.",
    inputSchema: {
      type: "object", properties: { manifest: manifestSchema, assets: { type: "object", minProperties: 1, maxProperties: 6, additionalProperties: base64 } },
      required: ["manifest", "assets"], additionalProperties: false,
    },
    async execute(args: Args) {
      const { paths, filename, data } = check(args.manifest);
      const assets = args.assets;
      if (!assets || typeof assets !== "object" || Array.isArray(assets) || Object.keys(assets).length !== paths.length)
        throw Error("Bitte genau die referenzierten Bilddateien mitgeben.");
      const files: Record<string, Uint8Array> = { "manifest.json": data };
      let total = data.length;
      for (const path of paths) {
        if (!Object.hasOwn(assets, path)) throw Error("Bild fehlt: " + path);
        const file = bytes((assets as Args)[path]);
        total += file.length;
        if (total > 8 * 1024 * 1024) throw Error("Entpackte Dateien überschreiten 8 MB.");
        files[path] = file;
      }
      const zip = Buffer.from(zipSync(files, { level: 1 }));
      if (zip.length > limit) throw Error("ZIP-Datei zu groß (maximal 3 MB).");
      return { ...await inspect(zip), filename, zipBase64: zip.toString("base64") };
    },
  },
] as const;
