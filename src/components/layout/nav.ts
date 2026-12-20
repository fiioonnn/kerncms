import type { KernClientData } from "@/components/kern/kern-provider";
import {
  BadgeCheck,
  FileText,
  Globe,
  History,
  Image,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  Library,
  MousePointerClick,
  Palette,
  Settings,
  Sparkles,
  Trash2,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

/**
 * `badge`: which live count from /api/status the sidebar shows next to the item.
 * `parent`: for pages that are not in the sidebar, the sidebar entry to highlight.
 */
export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: "formsUnread" | "approvalsOpen";
  parent?: string;
  /** Only shown when the AI assistant is set up for this person and offered outside the editor. */
  assistant?: boolean;
};

export const navigation: NavItem[] = [
  { label: "Übersicht", href: "/", icon: LayoutDashboard },
  { label: "KI-Assistent", href: "/assistant", icon: Sparkles, assistant: true },
  { label: "Sammlungen", href: "/collections", icon: Library },
  { label: "Medien", href: "/media", icon: Image },
  { label: "Formulare", href: "/forms", icon: Inbox, badge: "formsUnread" },
  { label: "Website", href: "/website", icon: Globe },
  { label: "Freigaben", href: "/approvals", icon: BadgeCheck, badge: "approvalsOpen" },
  { label: "Einstellungen", href: "/settings", icon: Settings },
];

const websiteSections = [
  { id: "globals", label: "Informationen", href: "/website", icon: Globe },
  { id: "trash", label: "Papierkorb", href: "/website?tab=trash", icon: Trash2 },
  { id: "history", label: "Verlauf", href: "/website?tab=history", icon: History },
];

export const websiteItems = [
  { id: "pages", label: "Seiten", href: "/pages", icon: FileText },
  ...websiteSections,
];

export function websiteItem(tab: unknown) {
  return websiteSections.find((item) => item.id === tab) ?? websiteSections[0];
}

/** Reachable via buttons and the user menu; not listed in the sidebar. */
export const secondaryItems: NavItem[] = [
  { label: "Visueller Editor", href: "/editor", icon: MousePointerClick, parent: "/pages" },
  { label: "Team", href: "/settings?tab=team", icon: Users, parent: "/settings" },
  { label: "Styleguide", href: "/styleguide", icon: Palette },
  { label: "Alle Websites", href: "/sites", icon: LayoutGrid },
  { label: "Profil", href: "/profile", icon: UserRound },
];

export const allNavItems: NavItem[] = [...navigation.filter((item) => item.href !== "/website"), ...websiteItems, ...secondaryItems];

export function showNavItem(item: NavItem, kern: Pick<KernClientData, "permissions" | "assistantPage">) {
  if (item.assistant) return kern.assistantPage;
  if (item.href === "/forms") return kern.permissions.includes("forms.read");
  if (item.href === "/settings?tab=team") return kern.permissions.includes("team.read");
  return true;
}

export function findNavItem(pathname: string) {
  return (
    allNavItems.find((item) => item.href === pathname) ??
    allNavItems
      .filter((item) => item.href !== "/" && pathname.startsWith(item.href))
      .sort((a, b) => b.href.length - a.href.length)[0]
  );
}
