import { Globe, Settings2, Building2, ContactRound, Menu } from "lucide-react";
import { formatChange } from "@/components/collections/format";
import { NamedIcon } from "@/components/collections/lucide-icon";
import { GlobalsEditor } from "./globals-editor";
import { Card } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/empty-state";
import { getGlobals } from "@/server/queries";

function SectionIcon({ label, icon }: { label: string; icon: string }) {
  const props = { className: "hidden size-4 shrink-0 sm:block", strokeWidth: 1.75 };
  switch (label) {
    case "Allgemein": return <Settings2 {...props} />;
    case "Firmendaten": return <Building2 {...props} />;
    case "Kontaktdaten": return <ContactRound {...props} />;
    case "Navigation": return <Menu {...props} />;
    default: return <NamedIcon name={icon} fallback="Globe" {...props} />;
  }
}

export async function GlobalsSection({ initialKey }: { initialKey?: string }) {
  const globals = await getGlobals();

  return (
    <>
      {globals.length === 0 ? (
        <Card>
          <EmptyState
            icon={Globe}
            title="Keine Informationen"
            description="Für diese Website sind noch keine übergreifenden Angaben eingerichtet."
          />
        </Card>
      ) : (
        <GlobalsEditor
          initialKey={initialKey}
          globals={globals.map((g) => ({
            global: g.global,
            values: g.values,
            updated: g.updatedAt ? `${formatChange(g.updatedAt)}${g.updatedBy ? ` · ${g.updatedBy}` : ""}` : null,
            icon: <SectionIcon label={g.global.label} icon={g.global.icon} />,
          }))}
        />
      )}
    </>
  );
}
