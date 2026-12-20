import type { collectionIcons } from "@/lib/collection-appearance";
import { Folder, ImageIcon, Newspaper, MessageCircleQuestionMark, Briefcase, Users, Calendar, Video, FileText, BookOpen, Quote, Mic, Package, Tag, MapPin, Building, House, GraduationCap, Utensils, Leaf, Star, Heart, Lightbulb, type LucideIcon } from "lucide-react";

export const symbols: Record<keyof typeof collectionIcons, LucideIcon> = {
  folder: Folder, newspaper: Newspaper, "message-circle-question-mark": MessageCircleQuestionMark,
  briefcase: Briefcase, users: Users, calendar: Calendar, image: ImageIcon, video: Video,
  "file-text": FileText, "book-open": BookOpen, quote: Quote, mic: Mic, package: Package,
  tag: Tag, "map-pin": MapPin, building: Building, house: House, "graduation-cap": GraduationCap,
  utensils: Utensils, leaf: Leaf, star: Star, heart: Heart, lightbulb: Lightbulb,
};
