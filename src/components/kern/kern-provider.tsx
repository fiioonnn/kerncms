"use client";

import { createContext, use, useEffect } from "react";
import type { Permission } from "@/lib/permissions";
import type { ContentStatus, KernConfig, RoleName } from "@/lib/kern-types";

export type KernClientData = {
  canLeave?: boolean;
  customRoleId?: string | null;
  pluginLinks?: { icon: string; id: string; name: string }[];
  user: { id: string; avatar?: string; name: string; email: string; canManagePlugins: boolean; isAdmin: boolean };
  role: RoleName;
  permissions: Permission[];
  site: {
    id: string;
    key: string;
    name: string;
    liveUrl: string | null;
    branch: string;
    requireApproval: boolean;
    source: "github" | "local";
    /** Public key for forms and analytics (/api/public/<key>/…). */
    publicKey: string;
    githubRepo: string | null;
  };
  sites: { customName: string | null; id: string; name: string; liveUrl: string | null; role: RoleName }[];
  config: KernConfig;
  pages: { name: string; title: string; path: string; status: ContentStatus }[];
  /** e.g. "/media/" — stored image values start with this. */
  mediaPrefix: string;
  /** The AI assistant is set up and this user may use it (in the editor). */
  assistant: boolean;
  /** It is also offered outside the editor: sidebar, topbar, command palette and its own page. */
  assistantPage: boolean;
};

const KernContext = createContext<KernClientData | null>(null);

export function KernProvider({ value, children }: { value: KernClientData; children: React.ReactNode }) {
  useEffect(() => {
    function markActive() {
      if (document.visibilityState !== "visible" || !document.hasFocus()) return;
      void fetch("/api/status", { method: "POST", headers: { "x-kern-site": value.site.id } }).catch(() => {});
    }
    markActive();
    const timer = setInterval(markActive, 60_000);
    window.addEventListener("focus", markActive);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", markActive);
    };
  }, [value.site.id]);
  return <KernContext value={value}>{children}</KernContext>;
}

export function useKern() {
  const value = use(KernContext);
  if (!value) throw new Error("useKern must be used inside <KernProvider>");
  return value;
}

/** Same as useKern, but null outside a site (e.g. login, styleguide demos). */
export function useOptionalKern() {
  return use(KernContext);
}

export function useCan(permission: Permission) {
  return useOptionalKern()?.permissions.includes(permission) ?? false;
}

/** URL the CMS can display an image from, given its stored value (e.g. /media/x.jpg). */
export function mediaSrc(value: string | undefined | null, mediaPrefix = "/media/") {
  if (!value) return "";
  if (/^(https?:)?\/\//.test(value) || value.startsWith("data:")) return value;
  if (value.startsWith(mediaPrefix)) return `/api/media/${value.slice(mediaPrefix.length).split("/").map(encodeURIComponent).join("/")}`;
  if (!value.startsWith("/")) return `/api/media/${value.split("/").map(encodeURIComponent).join("/")}`;
  // Other site paths (/logo.svg) live in the site's public folder, not in the CMS.
  return `/api/site-file?path=${encodeURIComponent(value)}`;
}
