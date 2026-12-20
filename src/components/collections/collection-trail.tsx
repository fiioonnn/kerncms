import Link from "next/link";
import { TopbarTitle } from "@/components/layout/topbar-slot";
import { ChevronRight, Library } from "lucide-react";
import type { CollectionDef } from "@/lib/kern-types";

export function CollectionTrail({
  collection,
  heading,
  action,
}: {
  collection?: Pick<CollectionDef, "key" | "label">;
  heading?: string;
  action?: React.ReactNode;
}) {
  const title = collection?.label ?? "Sammlungen";
  return (
    <>
      <TopbarTitle>
        <nav aria-label="Sammlungspfad" className="flex min-w-0 items-center gap-1.5 text-sm text-muted @sm/trail:gap-2.5 @sm/trail:text-base">
          {collection ? (
            <Link href="/collections" aria-label="Sammlungen" title="Sammlungen"
              className="flex min-w-0 items-center gap-2 rounded hover:text-foreground focus-visible:outline-accent">
              <Library className="size-[18px] shrink-0" strokeWidth={1.75} />
              <span className="hidden truncate @min-[23rem]/trail:block">Sammlungen</span>
            </Link>
          ) : (
            <Library className="size-[18px] shrink-0" strokeWidth={1.75} />
          )}
          {collection && <ChevronRight className="size-3.5 shrink-0" />}
          {collection && heading !== undefined ? (
            <Link href={`/collections/${collection.key}`} title={title} className="truncate rounded font-semibold tracking-tight text-foreground hover:text-accent focus-visible:outline-accent">
              {title}
            </Link>
          ) : (
            <h1 className="truncate font-semibold tracking-tight text-foreground" aria-current="page" title={title}>{title}</h1>
          )}
        </nav>
      </TopbarTitle>
      {heading !== undefined ? (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-[1_1_16rem] items-center gap-3">
            <h1 className="min-w-0 text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">{heading}</h1>
          </div>
          {action}
        </header>
      ) : action && <div className="@container mb-4 min-w-0">{action}</div>}
    </>
  );
}
