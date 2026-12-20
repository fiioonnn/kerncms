import { ChevronRight, Globe } from "lucide-react";
import { TopbarTitle } from "@/components/layout/topbar-slot";

export function WebsiteTrail({ label }: { label: string }) {
  return (
    <TopbarTitle>
      <nav aria-label="Website-Pfad" className="flex min-w-0 items-center gap-1.5 text-sm text-muted @sm/trail:gap-2.5 @sm/trail:text-base">
        <span className="flex items-center gap-2">
          <Globe className="size-[18px] shrink-0" strokeWidth={1.75} />
          <span className="hidden @min-[23rem]/trail:block">Website</span>
        </span>
        <ChevronRight className="size-3.5 shrink-0" />
        <h1 aria-current="page" className="truncate font-semibold tracking-tight text-foreground">{label}</h1>
      </nav>
    </TopbarTitle>
  );
}
