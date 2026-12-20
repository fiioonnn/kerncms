"use client";

import { Tooltip } from "@/components/ui/overlay";
import { useState, useTransition } from "react";
import { Check, Loader2, Pencil } from "lucide-react";
import { useKern } from "@/components/kern/kern-provider";
import { Button, buttonStyles } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { collectionColors, collectionIcons } from "@/lib/collection-appearance";
import { cn } from "@/lib/utils";
import { saveCollectionAppearance } from "@/server/actions/content";

type Props = {
  collectionKey: string;
  label: string;
  icon: string | null;
  color: string;
  defaultIcon: React.ReactNode;
  icons: Record<string, React.ReactNode>;
};

export function AppearancePicker({ collectionKey, label, icon, color, defaultIcon, icons }: Props) {
  const { site } = useKern();
  const [open, setOpen] = useState(false);
  const [symbol, setSymbol] = useState(icon);
  const [tone, setTone] = useState(color);
  const [pending, startTransition] = useTransition();
  const options = [{ key: null, name: "Standard", graphic: defaultIcon },
    ...Object.entries(collectionIcons).map(([key, name]) => ({ key, name, graphic: icons[key] })),
  ];

  function save() {
    startTransition(async () => {
      const result = await saveCollectionAppearance(site.id, collectionKey, symbol, tone);
      if (!result.ok) {
        toast.error("Speichern fehlgeschlagen", { description: result.error });
        return;
      }
      setOpen(false);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (next) {
          setSymbol(icon);
          setTone(color);
        }
        setOpen(next);
      }}
    >
      <Tooltip label={`Symbol und Farbe für ${label} ändern`}>
        <DialogTrigger
          aria-label={`Symbol und Farbe für ${label} ändern`}
          className={buttonStyles({ variant: "ghost", size: "icon", className: "relative mr-3 text-muted hover:text-foreground" })}
        >
          <Pencil strokeWidth={1.75} />
        </DialogTrigger>
      </Tooltip>
      <DialogContent
        title={`„${label}“ anpassen`}
        description="Symbol und Farbe sind für dein ganzes Team sichtbar."
        footer={
          <>
            <DialogClose disabled={pending} className={buttonStyles({ variant: "secondary" })}>Abbrechen</DialogClose>
            <Button onClick={save} disabled={pending || (symbol === icon && tone === color)}>
              {pending && <Loader2 className="animate-spin" />}
              Speichern
            </Button>
          </>
        }
      >
        <fieldset disabled={pending}>
          <legend className="mb-3 text-sm font-medium">Symbol</legend>
          <div className="grid grid-cols-5 gap-2 min-[380px]:grid-cols-6 sm:grid-cols-8">
            {options.map(({ key, name, graphic }) => (
              <Tooltip key={key ?? "default"} label={name}>
                <button
                  type="button"
                  aria-label={name}
                  aria-pressed={symbol === key}
                  onClick={() => setSymbol(key)}
                  className={cn(
                    "flex aspect-square items-center justify-center rounded-xl [&_svg]:size-5",
                    symbol === key ? cn(collectionColors[tone as keyof typeof collectionColors], "ring-2 ring-current") : "text-muted hover:bg-subtle hover:text-foreground",
                  )}
                >
                  {graphic}
                </button>
              </Tooltip>
            ))}
          </div>
        </fieldset>
        <fieldset className="mt-6" disabled={pending}>
          <legend className="mb-3 text-sm font-medium">Farbe</legend>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {Object.entries(collectionColors).map(([name, style]) => (
              <Tooltip key={name} label={name}>
                <button
                  type="button"
                  aria-label={name}
                  aria-pressed={tone === name}
                  onClick={() => setTone(name)}
                  className={cn("flex h-11 items-center justify-center rounded-xl aria-pressed:ring-2 aria-pressed:ring-current", style)}
                >
                  {tone === name ? <Check className="size-5" /> : <span className="size-4 rounded-full bg-current" />}
                </button>
              </Tooltip>
            ))}
          </div>
        </fieldset>
      </DialogContent>
    </Dialog>
  );
}
