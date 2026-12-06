"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Link2, Loader2, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Description, Field, Input, Label } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { connectAquisa, disconnectAquisaAction } from "@/server/actions/aquisa";

const day = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" });

/** The address of Aquisa, and the button that sends an administrator to Aquisa's approval page. */
export function AquisaConnect({ connected, url, connectedAt, result }: { connected: boolean; url: string; connectedAt: string | null; result: "connected" | "denied" | "failed" | null }) {
  const router = useRouter();
  const [address, setAddress] = useState(url);
  const [connecting, startConnecting] = useTransition();
  const [disconnecting, startDisconnecting] = useTransition();

  // Back from Aquisa: say how it went, then drop the mark from the address.
  useEffect(() => {
    if (!result) return;
    if (result === "connected") toast.success("Mit Aquisa verbunden");
    else if (result === "denied") toast.error("In Aquisa abgelehnt: kerncms ist nicht verbunden.");
    else toast.error("Die Verbindung zu Aquisa ist nicht zustande gekommen. Versuche es noch einmal.");
    router.replace("/admin/aquisa");
  }, [result, router]);

  function connect() {
    startConnecting(async () => {
      const started = await connectAquisa(address);
      if (!started.ok) return void toast.error(started.error);
      // To Aquisa's own page, where an administrator approves.
      window.location.assign(started.data.url);
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <Field>
        <Label>Adresse von Aquisa</Label>
        <Input
          type="url"
          inputMode="url"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="https://aquisa.example.com"
          disabled={connecting || disconnecting}
          autoComplete="off"
          spellCheck={false}
        />
        <Description>
          {connected && connectedAt
            ? `Verbunden seit ${day.format(new Date(connectedAt))}. Beim Anlegen eines Kunden kannst du jetzt einen aus Aquisa wählen.`
            : "Danach erscheint beim Anlegen eines Kunden eine Auswahl aus deinen Aquisa-Kunden."}
        </Description>
      </Field>
      <div className="flex flex-wrap gap-3">
        <Button onClick={connect} disabled={connecting || disconnecting || !address.trim()} variant={connected ? "secondary" : "primary"}>
          {connecting ? <Loader2 className="animate-spin" /> : <Link2 />}
          {connected ? "Neu verbinden" : "Mit Aquisa verbinden"}
        </Button>
        {connected && (
          <Button
            variant="secondary"
            disabled={connecting || disconnecting}
            onClick={() =>
              startDisconnecting(async () => {
                const done = await disconnectAquisaAction();
                if (!done.ok) return void toast.error(done.error);
                toast.success("Verbindung getrennt");
                router.refresh();
              })
            }
          >
            {disconnecting ? <Loader2 className="animate-spin" /> : <Unplug />}
            Trennen
          </Button>
        )}
      </div>
    </div>
  );
}
