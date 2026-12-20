import { CalendarCheck, FlaskConical, Puzzle, type LucideIcon } from "lucide-react";

const icons: Record<string, LucideIcon> = { calendar: CalendarCheck, flask: FlaskConical };

export function pluginIcon(key: string) {
  return Object.hasOwn(icons, key) ? icons[key] : Puzzle;
}
