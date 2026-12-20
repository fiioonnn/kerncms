import { Blocks, Library, Info, Inbox } from "lucide-react";
import { Card } from "@/components/ui/display";
import { CodeBlock } from "@/components/schema/code-block";
import type { KernConfig } from "@/lib/kern-types";
import { SettingsSection } from "./settings-ui";

export function Schema({ config, source, file }: { config: KernConfig; source: string; file: string }) {
  const groups = [
    ["Bausteine", config.blocks.length, Blocks],
    ["Sammlungen", config.collections.length, Library],
    ["Informationen", config.globals.length, Info],
    ["Formulare", config.forms.length, Inbox],
  ] as const;
  return (
    <div className="@container flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-3 @3xl:grid-cols-4 @3xl:gap-5">
        {groups.map(([label, count, Icon]) => (
          <Card key={label} className="flex flex-col gap-2 p-4 @3xl:p-5">
            <dt className="flex flex-wrap items-center gap-2 text-sm font-medium text-muted">
              <Icon className="size-4 text-accent" aria-hidden />{label}
            </dt>
            <dd className="text-2xl font-semibold tracking-tight tabular-nums">{count}</dd>
          </Card>
        ))}
      </dl>
      <SettingsSection title="Website-Schema">
        <div className="px-6 py-4">
          <CodeBlock code={source} filename={file} />
        </div>
      </SettingsSection>
    </div>
  );
}
