import type { FieldDef, GlobalDef } from "./kern-types";

const labels = {
  rechtsform: "Rechtsform",
  vertretung: "Vertretungsberechtigte",
  ustId: "Umsatzsteuer-Identifikationsnummer (USt-IdNr.)",
  wirtschaftsId: "Wirtschafts-Identifikationsnummer (W-IdNr.)",
  registerart: "Registerart",
  registergericht: "Registergericht",
  registernummer: "Registernummer",
  euid: "Europäische Registerkennung (EUID)",
  aufsichtsbehoerde: "Zuständige Aufsichtsbehörde",
  kammer: "Berufskammer",
  berufsbezeichnung: "Berufsbezeichnung",
  verleihungsstaat: "Verleihungsstaat",
  berufsrecht: "Berufsrechtliche Regelungen",
  inhaltlichVerantwortlich: "Inhaltlich verantwortlich",
};

export function isLegalField(field: FieldDef) {
  return Object.hasOwn(labels, field.name);
}

export function addCompanyFields(globals: GlobalDef[]) {
  let company = globals.find(g => g.label === "Firmendaten" || g.key === "firma");
  if (!company) {
    const site = globals.findIndex(g => g.key === "site" && g.path.endsWith("/site.json"));
    if (site < 0) return;
    const path = globals[site].path.replace(/site\.json$/, "firma.json");
    if (globals.some(g => g.path === path)) return;
    company = { key: "firma", path, label: "Firmendaten", icon: "building-2", description: "",
      fields: [{ name: "name", label: "Firmenname", type: "text" }] };
    globals.splice(site + 1, 0, company);
  }
  for (const [name, label] of Object.entries(labels)) {
    if (!company.fields.some(field => field.name === name)) {
      company.fields.push({ name, label, type: "text" });
    }
  }
}
