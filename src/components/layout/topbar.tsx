"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { Eye, Sparkles } from "lucide-react";
import { DeployStatus } from "@/components/history/deploy-status";
import { PublishButton } from "@/components/actions/publish";
import { useKern } from "@/components/kern/kern-provider";
import { buttonStyles } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/overlay";
import { Notifications } from "./notifications";
import { SearchButton } from "./command-palette";
import { TopbarSlot } from "./topbar-slot";
import { MobileNav } from "./sidebar";

export function Topbar() {
  const pathname = usePathname();
  const kern = useKern();

  return (
    <header className="@container/topbar sticky top-0 z-30 flex min-h-16 shrink-0 flex-wrap items-center border-b border-border bg-surface/85 px-2 backdrop-blur min-[340px]:px-4 sm:px-8">
      <MobileNav />
      <TopbarSlot />
      <div className="ml-auto flex h-16 shrink-0 items-center @xs:gap-1.5 @3xl:gap-3">
        <DeployStatus />

        {kern.assistantPage && pathname !== "/assistant" && (
          <Tooltip label="KI-Assistent">
            <Link href="/assistant" aria-label="KI-Assistent" className={buttonStyles({ variant: "ghost", size: "icon" })}>
              <Sparkles strokeWidth={1.75} />
            </Link>
          </Tooltip>
        )}

        <SearchButton className="lg:hidden" />
        <Notifications />

        {kern.site.liveUrl && (
          <Tooltip label="Live ansehen">
            <a
              href={kern.site.liveUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Live ansehen"
              className={buttonStyles({ variant: "ghost", size: "icon" })}
            >
              <Eye strokeWidth={1.75} />
            </a>
          </Tooltip>
        )}

        <PublishButton showCount className="@max-3xl:w-11 @max-3xl:px-0" />
      </div>
    </header>
  );
}
