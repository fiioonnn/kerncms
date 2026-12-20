"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useKern } from "@/components/kern/kern-provider";
import { SearchSelect } from "@/components/ui/search-select";
import { followSettingAnchor, searchableSettings } from "./sections";

export function SettingsSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  useEffect(() => {
    if (pathname !== "/settings" || params.has("tab")) return;
    function followAnchor() {
      if (["#website", "#publishing"].includes(window.location.hash)) {
        router.replace("/settings?tab=general" + window.location.hash);
      }
    }
    followAnchor();
    window.addEventListener("hashchange", followAnchor);
    return () => window.removeEventListener("hashchange", followAnchor);
  }, [params, pathname, router]);
  useEffect(() => {
    if (pathname !== "/settings") return;
    function reveal() {
      const hash = window.location.hash.slice(1);
      if (!hash) return;
      let id: string;
      try { id = decodeURIComponent(hash); } catch { return; }
      const fallback: Record<string, string> = {
        personal: "analytics", "s3-remove": "s3-credentials", "move-media": "storage",
        assign: "members", grant: "members", remove: "members",
      };
      const target = document.getElementById(id) ?? (id.startsWith("s3-") ? document.getElementById("storage") : null) ?? document.getElementById(fallback[id] ?? id.replace(/^(recipients|subject|test)-/, "form-"));
      if (!target?.closest(".settings-page")) return;
      const details = target.closest("details");
      if (details) details.open = true;
      target.scrollIntoView({ block: "center" });
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        target.animate([{ backgroundColor: "var(--color-accent-soft)" }, { backgroundColor: "transparent" }], 1500);
      }
    }
    const frame = requestAnimationFrame(reveal);
    window.addEventListener("hashchange", reveal);
    window.addEventListener("kern:setting", reveal);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", reveal);
      window.removeEventListener("kern:setting", reveal);
    };
  }, [params, pathname]);
  const kern = useKern();
  const items = searchableSettings(kern);
  if (!items.length) return null;
  return (
    <div className="w-80 max-w-full min-w-0">
      <SearchSelect items={items} label="Einstellungen suchen" onSelect={(item) => {
        if (!followSettingAnchor(item.value)) router.push(item.value);
      }} />
    </div>
  );
}
