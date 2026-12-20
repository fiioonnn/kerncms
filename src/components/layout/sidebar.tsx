"use client";

import { pluginIcon } from "@/components/plugins/icons";

import { Tooltip } from "@/components/ui/overlay";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Check, ChevronDown, ChevronsUpDown, LayoutGrid, Loader2, LogOut, Menu as MenuIcon, Moon, Pencil, Eye, Plus, Shield, UserRound, X } from "lucide-react";
import { Logo } from "@/components/auth/auth-shell";
import { useKern } from "@/components/kern/kern-provider";
import { useStatus } from "@/components/history/use-status";
import { buttonStyles } from "@/components/ui/button";
import { Avatar } from "@/components/ui/display";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuSwitchItem, MenuTrigger } from "@/components/ui/menu";
import { toast } from "@/components/ui/toast";
import { roleLabels } from "@/lib/kern-types";
import { cn } from "@/lib/utils";
import { logout } from "@/server/actions/auth";
import { switchSite } from "@/server/actions/site";
import { SearchButton } from "./command-palette";
import { findNavItem, navigation, showNavItem, websiteItem, websiteItems, type NavItem } from "./nav";
import { SiteIcon } from "./site-icon";
import { setDarkMode, useDarkMode } from "./theme";

function hostOf(url: string | null) {
  if (!url) return "Keine Live-Adresse";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function SidebarGroup({ group, items, currentId, onNavigate, count }: {
  group: NavItem;
  count?: number;
  items: { id: string; href: string; label: string; count?: number }[];
  currentId?: string;
  onNavigate?: () => void;
}) {
  const active = Boolean(currentId);
  const [expanded, setExpanded] = useState(active);
  const id = useId();
  const groupRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = groupRef.current;
    const nav = element?.parentElement;
    if (!expanded || !element || !nav) return;
    const bounds = element.getBoundingClientRect();
    const viewport = nav.getBoundingClientRect();
    if (bounds.bottom > viewport.bottom) {
      nav.scrollTop += Math.min(bounds.bottom - viewport.bottom, bounds.top - viewport.top);
    }
  }, [expanded]);
  return (
    <div ref={groupRef}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded(!expanded)}
        className={cn(
          "flex h-11 w-full items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors hover:bg-subtle focus-visible:outline-accent",
          active ? "text-accent" : "text-foreground/80 hover:text-foreground",
        )}
      >
        <group.icon className="size-5" strokeWidth={1.75} />
        {group.label}
        {!!count && <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-white">{count}</span>}
        <ChevronDown className={cn("ml-auto size-4 transition-transform", !expanded && "-rotate-90")} />
      </button>
      <ul id={id} hidden={!expanded} className="my-1 ml-[21px] space-y-0.5 border-l border-border pl-3">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={currentId === item.id ? "page" : undefined}
              className={cn(
                "flex h-10 items-center rounded-lg px-3 text-[15px] font-medium transition-colors focus-visible:outline-accent",
                currentId === item.id ? "bg-accent-soft text-accent" : "text-muted hover:bg-subtle hover:text-foreground",
              )}
            >
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {!!item.count && <span className="ml-1 rounded-full bg-accent-soft px-2 text-xs text-accent">{item.count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const active = findNavItem(pathname);
  const params = useSearchParams();
  const tab = params.get("tab");
  const section = active?.parent ?? active?.href;
  const websiteId = section === "/pages" ? "pages" : section === "/website" ? websiteItem(tab).id : undefined;
  const kern = useKern();
  const pluginItems: NavItem[] = (kern.pluginLinks ?? []).map(plugin => ({
    icon: pluginIcon(plugin.icon), label: plugin.name, href: "/plugins/" + encodeURIComponent(plugin.id),
  }));
  const items = navigation.flatMap(item => item.href === "/settings" ? [...pluginItems, item] : [item]);
  const canEditPages = kern.permissions.includes("pages.edit");
  const editorLabel = canEditPages ? "Website bearbeiten" : "Website ansehen";
  const EditorIcon = canEditPages ? Pencil : Eye;
  const status = useStatus();
  const [switching, startSwitch] = useTransition();
  const logoutForm = useId();
  const dark = useDarkMode();
  const site = kern.site;

  function changeSite(id: string, name: string) {
    if (id === site.id) return;
    startSwitch(async () => {
      const result = await switchSite(id);
      if (!result.ok) {
        toast.error("Wechseln fehlgeschlagen", { description: result.error });
        return;
      }
      toast.info(`Gewechselt zu ${name}`);
      onNavigate?.();
      router.push("/");
      router.refresh();
    });
  }

  return (
    <>
      {/* Brand */}
      <div className="flex h-20 items-center justify-between gap-3 pr-4 pl-6">
        <Link href="/" onClick={onNavigate} aria-label="kerncms, zur Übersicht" className="flex rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <Logo />
        </Link>
        {!onNavigate && <SearchButton className="size-8 rounded-lg border border-border [&_svg]:size-4" />}
      </div>

      {/* Site switcher */}
      <div className="px-4 pb-2">
        <Menu>
          <MenuTrigger className="flex h-14 w-full items-center gap-3 rounded-xl border border-border px-3 text-left transition-colors outline-none hover:bg-subtle focus-visible:ring-2 focus-visible:ring-accent data-popup-open:bg-subtle">
            {switching ? (
              <span className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <Loader2 className="size-4 animate-spin" />
              </span>
            ) : (
              <SiteIcon siteId={site.id} name={site.name} className="size-9 text-sm" />
            )}
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate text-[15px] font-medium">{site.name}</span>
              <span className="truncate text-sm text-muted">{hostOf(site.liveUrl)}</span>
            </span>
            <ChevronsUpDown className="size-4 text-muted" />
          </MenuTrigger>
          <MenuContent align="start" className="w-64">
            <MenuLabel>Websites</MenuLabel>
            {kern.sites.map((s) => (
              <MenuItem key={s.id} onClick={() => changeSite(s.id, s.name)} className="h-12">
                <SiteIcon siteId={s.id} name={s.name} className="size-8 text-xs" />
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate">{s.name}</span>
                  <span className="truncate text-sm text-muted">{s.customName ?? roleLabels[s.role]}</span>
                </span>
                {s.id === site.id && <Check className="size-4 text-accent" />}
              </MenuItem>
            ))}
            <MenuSeparator />
            <MenuItem icon={LayoutGrid} render={<Link href="/sites" onClick={onNavigate} />}>
              Alle Websites
            </MenuItem>
            {kern.user.isAdmin && (
              <MenuItem icon={Plus} render={<Link href="/admin/sites/new" onClick={onNavigate} />}>
                Website verbinden
              </MenuItem>
            )}
            {kern.user.isAdmin && (
              <MenuItem icon={Shield} render={<Link href="/admin" onClick={onNavigate} />}>
                Admin-Bereich
              </MenuItem>
            )}
          </MenuContent>
        </Menu>
      </div>

      {/* Navigation */}
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-4 py-3 [&>*]:shrink-0">
        {items.map((item) => {
          if (!showNavItem(item, kern)) return null;
          if (item.href === "/website") {
            const currentId = websiteId;
            return (
              <SidebarGroup
                key={`${item.href}-${Boolean(currentId)}`}
                group={item}
                items={websiteItems}
                currentId={currentId}
                onNavigate={onNavigate}
              />
            );
          }
          const isActive = (section ?? pathname) === item.href;
          const badge = item.badge ? (status?.[item.badge] ?? 0) : 0;
          if (item.href === "/approvals" && !site.requireApproval && badge === 0) return null;
          return (
            <Link
              key={item.href}
              aria-current={isActive ? "page" : undefined}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors",
                isActive
                  ? "bg-accent-soft text-accent"
                  : "text-foreground/80 hover:bg-subtle hover:text-foreground",
              )}
            >
              <item.icon className="size-5 shrink-0" strokeWidth={1.75} />
              <span className="flex-1">{item.label}</span>
              {badge > 0 ? (
                <span
                  aria-label={`${badge} offen`}
                  className={cn(
                    "flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums",
                    isActive ? "bg-accent text-white" : "bg-subtle text-foreground",
                  )}
                >
                  {badge > 99 ? "99+" : badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="shrink-0 p-4">
        <Link href="/editor" onClick={onNavigate} className={buttonStyles({ className: "w-full px-3" })}>
          <EditorIcon strokeWidth={1.75} />
          {editorLabel}
        </Link>
      </div>

      {/* User menu */}
      <form id={logoutForm} action={logout} hidden />
      <div className="border-t border-border p-3">
        <Menu>
          <MenuTrigger className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors outline-none hover:bg-subtle focus-visible:ring-2 focus-visible:ring-accent data-popup-open:bg-subtle">
            <Avatar src={kern.user.avatar} name={kern.user.name} />
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate text-[15px] font-medium">{kern.user.name}</span>
              <span className="truncate text-sm text-muted">{kern.user.email}</span>
            </span>
            <ChevronsUpDown className="size-4 text-muted" />
          </MenuTrigger>
          <MenuContent side="top" align="start" className="w-64">
            <MenuItem icon={UserRound} render={<Link href="/profile" onClick={onNavigate} />}>
              Profil
            </MenuItem>
            <MenuSwitchItem icon={Moon} checked={dark} onCheckedChange={setDarkMode}>
              Dunkler Modus
            </MenuSwitchItem>
            <MenuSeparator />
            {kern.user.isAdmin && (
              <MenuItem icon={Shield} render={<Link href="/admin" onClick={onNavigate} />}>
                Admin-Bereich
              </MenuItem>
            )}
            <MenuItem icon={LogOut} nativeButton render={<button type="submit" form={logoutForm} className="w-full text-left" />}>
              Abmelden
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </>
  );
}

/** Desktop sidebar (from 1024 px). */
export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh w-72 shrink-0 flex-col border-r border-border bg-surface lg:flex">
      <SidebarContent />
    </aside>
  );
}

/** Hamburger button + slide-in navigation for narrow screens. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <BaseDialog.Root open={open} onOpenChange={setOpen}>
      <Tooltip label="Menü öffnen">
        <BaseDialog.Trigger aria-label="Menü öffnen" className={buttonStyles({ variant: "ghost", size: "icon", className: "-ml-2 lg:hidden" })}>
          <MenuIcon strokeWidth={1.75} />
        </BaseDialog.Trigger>
      </Tooltip>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-50 bg-backdrop/30 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 lg:hidden" />
        <BaseDialog.Popup className="fixed inset-y-0 left-0 z-50 flex w-[min(20rem,calc(100vw-3rem))] flex-col bg-surface shadow-popover outline-none transition-transform duration-200 ease-out data-ending-style:-translate-x-full data-starting-style:-translate-x-full lg:hidden">
          <BaseDialog.Title className="sr-only">Navigation</BaseDialog.Title>
          <Tooltip label="Menü schließen">
            <BaseDialog.Close aria-label="Menü schließen" className={buttonStyles({ variant: "ghost", size: "icon", className: "absolute top-2.5 right-2.5 size-10" })}>
              <X strokeWidth={1.75} />
            </BaseDialog.Close>
          </Tooltip>
          <SidebarContent onNavigate={() => setOpen(false)} />
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
