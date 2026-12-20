"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ArrowRight, Loader2, RotateCcw, Unplug } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Description, Field, Input, Label } from "@/components/ui/field";
import { Tab, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { connectExistingGithubApp, disconnectGithubApp } from "@/server/actions/admin";
import { GithubIcon } from "../_components/github-icon";

type SetupProps = { webhookUrl?: string; onConnected?: () => void };

export function AppSetupForm({ webhookUrl, onConnected }: SetupProps) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  function connect(form: FormData) {
    setError(null);
    startTransition(async () => {
      const result = await connectExistingGithubApp(form);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(`${result.data.name} ist verbunden`);
      onConnected?.();
      router.replace("/admin/github");
    });
  }

  return (
    <Tabs defaultValue="new">
      <TabsList aria-label="GitHub-App einrichten">
        <Tab value="new" disabled={pending} className="max-sm:h-auto max-sm:flex-1 max-sm:px-2 max-sm:py-3 max-sm:whitespace-normal">Neue App anlegen</Tab>
        <Tab value="existing" className="max-sm:h-auto max-sm:flex-1 max-sm:px-2 max-sm:py-3 max-sm:whitespace-normal">Bestehende App verbinden</Tab>
      </TabsList>
      <TabPanel value="new" className="pt-5">
        <p className="mb-5 text-[15px] text-muted">kerncms bereitet die App mit den passenden Rechten vor. Du bestätigst die Einrichtung auf GitHub.</p>
        <NewAppForm />
      </TabPanel>
      <TabPanel value="existing" className="pt-5">
        <form
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            connect(new FormData(event.currentTarget));
          }}
          className="flex flex-col gap-5"
        >
          <p className="text-[15px] text-muted">
            Öffne auf GitHub die Einstellungen deiner App unter „Developer settings“ → „GitHub Apps“. Dort findest du die App-ID und kannst unter „Private keys“ einen Schlüssel erzeugen.
          </p>
          <Field>
            <Label>App-ID</Label>
            <Input required name="appId" inputMode="numeric" pattern="[0-9]+" autoComplete="off" disabled={pending} />
          </Field>
          <label className="flex flex-col gap-2 text-[15px] font-medium">
            Privater Schlüssel (.pem)
            <input
              type="file"
              name="privateKey"
              accept=".pem"
              required
              disabled={pending}
              className="w-full cursor-pointer rounded-xl border border-border-strong p-2 text-sm font-normal file:mr-3 file:cursor-pointer file:rounded-lg file:bg-subtle file:px-3 file:py-2 file:font-medium"
            />
            <span className="text-sm font-normal text-muted">kerncms prüft die Verbindung und speichert den Schlüssel verschlüsselt.</span>
          </label>
          {webhookUrl && (
            <Field>
              <Label>Webhook-Secret (optional)</Label>
              <Input type="password" name="webhookSecret" autoComplete="new-password" disabled={pending} />
              <Description>
                Für sofortige Updates bei Pushes auf GitHub dasselbe Secret und diese Webhook-URL eintragen
                <code className="block break-all">{webhookUrl}</code>
              </Description>
            </Field>
          )}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button type="submit" className="self-start" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <GithubIcon />}
            {pending ? "Verbindung wird geprüft…" : "App verbinden"}
          </Button>
        </form>
      </TabPanel>
    </Tabs>
  );
}

/** Starts GitHub's manifest flow in the same tab (GET /api/github-app/setup). */
function NewAppForm() {
  const [name, setName] = useState("kerncms");
  const [org, setOrg] = useState("");
  const [sending, setSending] = useState(false);

  // Coming back from GitHub with the back button restores the page from cache: re-enable the form.
  useEffect(() => {
    const reset = () => setSending(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  return (
    <form method="get" action="/api/github-app/setup" onSubmit={() => setSending(true)} className="flex flex-col gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field>
          <Label>Name der App</Label>
          <Input name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={34} required autoComplete="off" />
          <Description>Muss auf GitHub eindeutig sein, zum Beispiel mit dem Namen der Agentur.</Description>
        </Field>
        <Field>
          <Label>Organisation (optional)</Label>
          <Input name="org" value={org} onChange={(e) => setOrg(e.target.value)} autoComplete="off" spellCheck={false} />
          <Description>Leer lassen, um die App unter deinem persönlichen Konto anzulegen.</Description>
        </Field>
      </div>
      <Button type="submit" className="self-start" disabled={sending || !name.trim()}>
        {sending ? <Loader2 className="animate-spin" /> : <GithubIcon />}
        App auf GitHub anlegen
        {!sending && <ArrowRight />}
      </Button>
    </form>
  );
}

export function ResetupButton({ webhookUrl }: { webhookUrl?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <RotateCcw />
        Neu einrichten
      </Button>
      <DialogContent
        title="GitHub-App neu einrichten"
        description="Die gewählte App ersetzt die bisherige Verbindung in kerncms. Die bisherige App bleibt auf GitHub bestehen."
        size="lg"
      >
        <AppSetupForm webhookUrl={webhookUrl} onConnected={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

export function DisconnectButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <ConfirmDialog
      title="GitHub-App trennen?"
      description="kerncms vergisst die Zugangsdaten der App. Die App selbst bleibt auf GitHub bestehen und lässt sich dort löschen. Geht nur, wenn keine GitHub-Website mehr verbunden ist."
      confirmLabel="Trennen"
      danger
      triggerClassName={buttonStyles({ variant: "secondary", className: "text-danger" })}
      trigger={
        <>
          {pending ? <Loader2 className="animate-spin" /> : <Unplug />}
          Trennen
        </>
      }
      onConfirm={() =>
        startTransition(async () => {
          const result = await disconnectGithubApp();
          if (!result.ok) {
            toast.error("Trennen fehlgeschlagen", { description: result.error });
            return;
          }
          toast.success("GitHub-App getrennt");
          router.replace("/admin/github");
        })
      }
    />
  );
}
