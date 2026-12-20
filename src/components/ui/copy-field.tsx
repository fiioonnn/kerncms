"use client";

import { Copy } from "lucide-react";
import { Tooltip } from "./overlay";
import { Button } from "./button";
import { toast } from "./toast";

export const fieldButton = "size-8 gap-1.5 rounded-lg text-sm [&_svg]:size-4";

export function CopyField({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center rounded-xl border border-border bg-subtle/60 gap-1 pl-3 pr-1.5 focus-within:ring-2 focus-within:ring-accent/30">
      <input aria-label={label} value={value} readOnly onFocus={event => event.target.select()}
        className="h-11 min-w-0 flex-1 bg-transparent font-mono text-sm outline-none" />
      {children}
      <Tooltip label="Kopieren">
        <Button type="button" aria-label={label + " kopieren"} variant="ghost" size="icon" className={fieldButton} onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            toast.success("In die Zwischenablage kopiert");
          } catch {
            toast.error("Kopieren fehlgeschlagen");
          }
        }}>
          <Copy />
        </Button>
      </Tooltip>
    </div>
  );
}
