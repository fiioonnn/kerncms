import { Badge } from "@/components/ui/display";
import { Tooltip } from "@/components/ui/overlay";

export function PluginBadge({ name }: { name?: string }) {
  if (!name) return null;
  return (
    <Tooltip label={name} side="top">
      <span className="inline-flex shrink-0">
        <Badge tone="accent" className="h-5 px-2 text-xs">Plugin<span className="sr-only"> {name}</span></Badge>
      </span>
    </Tooltip>
  );
}
