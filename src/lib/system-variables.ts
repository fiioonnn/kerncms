import type { GlobalDef } from "./kern-types";

export const systemVariables: GlobalDef = {
  key: "system",
  label: "System",
  description: "Dynamische Angaben beim Seitenaufruf",
  icon: "clock",
  path: "",
  fields: Object.entries({
    date: "Datum",
    time: "Uhrzeit",
    year: "Jahr",
    weekday: "Wochentag",
    language: "Browsersprache",
    timezone: "Zeitzone",
    country: "Land laut Browsereinstellung",
    url: "Seitenadresse",
  }).map(([name, label]) => ({ name, label, type: "text" })),
};
