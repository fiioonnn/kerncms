"use client";

import { useTransition, useState } from "react";
import { Fingerprint, Loader2, Trash2 } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/display";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { startEnrollment, finishEnrollment, removePasskey, startPasskeyLogin, finishPasskeyLogin } from "@/server/actions/passkeys";

function message(error: unknown) {
  if (!window.PublicKeyCredential) return "Passkeys sind in diesem Browser oder unter dieser Adresse nicht verfügbar.";
  if (error instanceof Error && error.name === "NotAllowedError") return "Passkey-Anfrage abgebrochen oder abgelaufen.";
  return "Der Passkey konnte nicht verwendet werden. Bitte versuche es erneut.";
}

export function PasskeyCard({ entries }: { entries: { id: string; rpId: string; createdAt: string }[] }) {
  const [busy, start] = useTransition();
  return (
    <Card id="passkeys">
      <CardHeader title="Passkeys" description="Mit Fingerabdruck, Gesichtserkennung oder Geräte-PIN anmelden." />
      <CardContent className="flex flex-col gap-3">
        {entries.map(entry => (
          <div className="flex items-center justify-between gap-2" key={entry.id}>
            <div className="min-w-0">
              <p className="truncate font-medium">{entry.rpId}</p>
              <p className="text-sm text-muted">{new Date(entry.createdAt).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" })}</p>
            </div>
            <ConfirmDialog title="Passkey entfernen?" description="Dieser Passkey funktioniert danach nicht mehr für dein Konto. Du kannst weiterhin einen E-Mail-Code verwenden."
              trigger={<><Trash2 /><span className="sr-only">Passkey entfernen</span></>}
              triggerClassName={buttonStyles({ variant: "ghost", size: "icon" })}
              danger confirmLabel="Entfernen" onConfirm={() => start(async () => {
                try { await removePasskey(entry.id); toast.success("Passkey entfernt"); }
                catch { toast.error("Passkey konnte nicht entfernt werden."); }
              })} />
          </div>
        ))}
        <Button type="button" variant="secondary" disabled={busy} onClick={() => start(async () => {
          try {
            const { startRegistration } = await import("@simplewebauthn/browser");
            const response = await startRegistration({ optionsJSON: await startEnrollment() });
            await finishEnrollment(response);
            toast.success("Passkey hinzugefügt");
          } catch (error) { toast.error(message(error)); }
        })}>
          {busy ? <Loader2 className="animate-spin" /> : <Fingerprint />} Passkey hinzufügen
        </Button>
      </CardContent>
    </Card>
  );
}

export function PasskeyLogin({ next }: { next?: string }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <>
      <Button type="button" size="lg" variant="secondary" disabled={busy} onClick={() => start(async () => {
        setError("");
        try {
          const { startAuthentication } = await import("@simplewebauthn/browser");
          const response = await startAuthentication({ optionsJSON: await startPasskeyLogin() });
          if (!await finishPasskeyLogin(response)) {
            setError("Anmeldung fehlgeschlagen. Bitte verwende einen E-Mail-Code.");
            return;
          }
          const target = new URL(next || "/", location.origin);
          location.assign(target.origin === location.origin ? target.href : "/");
        } catch (error) { setError(message(error)); }
      })}>
        {busy ? <Loader2 className="animate-spin" /> : <Fingerprint />} Mit Passkey anmelden
      </Button>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </>
  );
}
