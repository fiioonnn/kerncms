"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Loader2, Plus, Search, X } from "lucide-react";
import { Button, buttonStyles, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { Badge } from "@/components/ui/display";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Label, Textarea } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { createCustomer, type CustomerInput } from "@/server/actions/admin";
import { searchAquisaCustomers } from "@/server/actions/aquisa";
import type { AquisaCustomer } from "@/server/aquisa";
import { ErrorNote } from "./shared";

export const emptyCustomer: CustomerInput = { name: "", contactName: "", contactEmail: "", phone: "", notes: "" };

/** Name, contact and notes of a customer. Used for creating and editing. */
export function CustomerFields({
  value,
  onChange,
  disabled,
  stacked,
}: {
  value: CustomerInput;
  onChange: (next: CustomerInput) => void;
  disabled?: boolean;
  /** One column, for narrow cards. */
  stacked?: boolean;
}) {
  const set = (key: keyof CustomerInput) => (e: { target: { value: string } }) => onChange({ ...value, [key]: e.target.value });
  return (
    <div className={cn("grid gap-5", !stacked && "sm:grid-cols-2")}>
      <Field className={cn(!stacked && "sm:col-span-2")}>
        <Label>Name</Label>
        <Input value={value.name} onChange={set("name")} disabled={disabled} required autoComplete="off" />
      </Field>
      <Field>
        <Label>Ansprechperson</Label>
        <Input value={value.contactName} onChange={set("contactName")} disabled={disabled} autoComplete="off" />
      </Field>
      <Field>
        <Label>E-Mail</Label>
        <Input type="email" value={value.contactEmail} onChange={set("contactEmail")} disabled={disabled} autoComplete="off" />
      </Field>
      <Field>
        <Label>Telefon</Label>
        <Input type="tel" value={value.phone} onChange={set("phone")} disabled={disabled} autoComplete="off" />
      </Field>
      <Field className={cn(!stacked && "sm:col-span-2")}>
        <Label>Notizen</Label>
        <Textarea value={value.notes} onChange={set("notes")} disabled={disabled} rows={3} />
      </Field>
    </div>
  );
}

/**
 * Take a customer over from Aquisa: search its list, pick one, and the fields below are filled in.
 * Only there when kerncms is connected to Aquisa (Admin → Aquisa); nothing shows otherwise.
 */
function AquisaPicker({ value, onPick, onClear, disabled }: { value: CustomerInput; onPick: (customer: AquisaCustomer) => void; onClear: () => void; disabled?: boolean }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState<{ connected: boolean; customers: AquisaCustomer[]; error: string | null } | null>(null);

  useEffect(() => {
    let current = true;
    // A short pause while typing, none for the first list.
    const timer = setTimeout(
      async () => {
        const result = await searchAquisaCustomers(q);
        if (!current) return;
        if (!result.ok) setState((s) => ({ connected: true, customers: s?.customers ?? [], error: result.error }));
        else setState({ connected: result.data.connected, customers: result.data.connected ? result.data.customers : [], error: null });
      },
      q ? 250 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [q]);

  // Not connected (or not asked yet): nothing to offer.
  if (!state?.connected) return null;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[15px] font-medium">Aus Aquisa übernehmen</p>
        {value.aquisaId && (
          <button type="button" onClick={onClear} disabled={disabled} className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
            <X className="size-4" />
            Auswahl aufheben
          </button>
        )}
      </div>
      {value.aquisaId ? (
        <p className="text-[15px] text-muted">„{value.name}“ kommt aus Aquisa. Du kannst die Angaben unten noch ändern.</p>
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" strokeWidth={1.75} />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kunden in Aquisa suchen" className="pl-10" disabled={disabled} autoComplete="off" />
          </div>
          {state.error ? (
            <p className="text-sm text-danger">{state.error}</p>
          ) : state.customers.length === 0 ? (
            <p className="text-sm text-muted">{q ? "Nichts gefunden." : "In Aquisa gibt es noch keine Kunden."}</p>
          ) : (
            <ul className="flex max-h-52 flex-col overflow-y-auto rounded-xl border border-border">
              {state.customers.map((c) => (
                <li key={c.id} className="border-b border-border last:border-0">
                  <button
                    type="button"
                    disabled={disabled || c.inKerncms}
                    onClick={() => onPick(c)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors outline-none hover:bg-subtle focus-visible:bg-subtle disabled:opacity-60 disabled:hover:bg-transparent"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium">{c.name}</span>
                      <span className="block truncate text-sm text-muted">{[c.trade, c.city].filter(Boolean).join(" · ")}</span>
                    </span>
                    {c.inKerncms && <Badge tone="neutral">schon angelegt</Badge>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/**
 * "Neuer Kunde" dialog. Without `onCreated` it opens the new customer's page afterwards;
 * with it, the caller decides (e.g. selects the customer in a form).
 */
export function NewCustomerDialog({
  onCreated,
  label = "Neuer Kunde",
  variant = "primary",
  size = "md",
}: {
  onCreated?: (customer: { id: string; name: string; contactEmail: string }) => void;
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<CustomerInput>(emptyCustomer);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await createCustomer(value);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(`${value.name.trim()} angelegt`);
      setOpen(false);
      setValue(emptyCustomer);
      if (onCreated) onCreated({ id: result.data.id, name: value.name.trim(), contactEmail: value.contactEmail.trim().toLowerCase() });
      else router.push(`/admin/customers/${result.data.id}`);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        <Plus />
        {label}
      </Button>
      <DialogContent
        title="Neuer Kunde"
        description="Ein Kunde bündelt eine oder mehrere Websites und die Personen, die sie pflegen."
        size="lg"
        footer={
          <>
            <DialogClose className={buttonStyles({ variant: "secondary" })} disabled={pending}>
              Abbrechen
            </DialogClose>
            <Button onClick={submit} disabled={pending || !value.name.trim()}>
              {pending && <Loader2 className="animate-spin" />}
              Kunde anlegen
            </Button>
          </>
        }
      >
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation(); // the dialog may be rendered inside another form (React events bubble through portals)
            submit();
          }}
        >
          <AquisaPicker
            value={value}
            disabled={pending}
            onPick={(c) => setValue({ name: c.name, contactName: c.contactName, contactEmail: c.contactEmail, phone: c.phone, notes: c.notes, aquisaId: c.id })}
            onClear={() => setValue(emptyCustomer)}
          />
          <CustomerFields value={value} onChange={setValue} disabled={pending} />
          {error && <ErrorNote>{error}</ErrorNote>}
          <button type="submit" hidden />
        </form>
      </DialogContent>
    </Dialog>
  );
}
