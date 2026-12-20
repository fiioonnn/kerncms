export const collectionColors = {
  Blau: "bg-accent-soft text-accent",
  Violett: "bg-violet-100 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300",
  Rosa: "bg-pink-100 text-pink-700 dark:bg-pink-400/15 dark:text-pink-300",
  Rot: "bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300",
  Orange: "bg-orange-100 text-orange-700 dark:bg-orange-400/15 dark:text-orange-300",
  Grün: "bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
  Türkis: "bg-cyan-100 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300",
  Grau: "bg-subtle text-muted",
};

export const collectionIcons = {
  folder: "Ordner",
  newspaper: "Beiträge",
  "message-circle-question-mark": "Fragen",
  briefcase: "Projekte",
  users: "Team",
  calendar: "Termine",
  image: "Bilder",
  video: "Videos",
  "file-text": "Dokumente",
  "book-open": "Buch",
  quote: "Zitate",
  mic: "Podcast",
  package: "Produkte",
  tag: "Etikett",
  "map-pin": "Standorte",
  building: "Gebäude",
  house: "Haus",
  "graduation-cap": "Kurse",
  utensils: "Rezepte",
  leaf: "Blatt",
  star: "Stern",
  heart: "Herz",
  lightbulb: "Ideen",
};

export type FolderAppearance = { icon: string; color: string };
export type MediaFolder = FolderAppearance & { path: string };
