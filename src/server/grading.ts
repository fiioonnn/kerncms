/** Colour changes the editor offers for images and videos. */
export type Grading = {
  /** -100..100 */
  brightness?: number;
  contrast?: number;
  saturation?: number;
  warmth?: number;
  filter?: "none" | "warm" | "cool" | "mono" | "vintage" | "vivid" | "fade";
};

/** Combines the sliders with the filter preset into factors (1 = unchanged; warmth: 0 = unchanged). */
export function gradingFactors(edit: Grading) {
  let saturation = 1 + (edit.saturation ?? 0) / 100;
  if (edit.filter === "vivid") saturation *= 1.35;
  if (edit.filter === "fade") saturation *= 0.75;
  if (edit.filter === "vintage") saturation *= 0.8;
  return {
    brightness: 1 + (edit.brightness ?? 0) / 100,
    saturation: Math.max(0, saturation),
    contrast: 1 + (edit.contrast ?? 0) / 100 + (edit.filter === "vivid" ? 0.1 : edit.filter === "fade" ? -0.15 : 0),
    mono: edit.filter === "mono",
    warmth: (edit.warmth ?? 0) / 100 + (edit.filter === "warm" || edit.filter === "vintage" ? 0.25 : edit.filter === "cool" ? -0.25 : 0),
  };
}
