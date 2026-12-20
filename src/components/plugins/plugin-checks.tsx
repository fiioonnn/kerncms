"use client";

import { useState, useTransition } from "react";
import { CircleCheck, CircleX, Loader2, Play } from "lucide-react";
import { Button, Input, Modal, Row, Stack } from "./kit";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import type { PluginViewProps } from "./routes";
import { Badge, Card } from "@/components/ui/display";
import { addTestRecord, runPluginChecks } from "@/server/actions/plugin-checks";

type Check = { label: string; ok: boolean; detail: string };

export function PluginChecks({ records }: PluginViewProps) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();
  const [results, setResults] = useState<Check[]>([]);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const passed = results.filter(result => result.ok).length;

  function check() {
    start(async () => {
      try {
        const response = await runPluginChecks();
        setFailed(!response.ok || response.data.length === 0);
        setResults(response.ok ? response.data : []);
      } catch {
        setFailed(true);
        setResults([]);
      }
    });
  }

  function save() {
    start(async () => {
      const result = await addTestRecord(message);
      if (!result.ok) { toast.error(result.error); return; }
      setMessage("");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Stack>
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Plugin-Schnittstellen prüfen</h2>
          <p className="mt-1 text-[15px] text-muted">Die Prüfung verändert keine Inhalte Ihrer Website.</p>
        </div>
        <Button onClick={check} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Play />}
          {pending ? "Prüfung läuft …" : results.length ? "Erneut prüfen" : "Prüfung starten"}
        </Button>
      </div>
      <div aria-live="polite">
        {!pending && failed && <p className="border-t border-border p-5 text-danger">Die Prüfung konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut.</p>}
        {!pending && results.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-border bg-subtle px-5 py-3">
            <h3 className="font-medium">Ergebnisse</h3>
            <Badge tone={passed === results.length ? "success" : "warning"}>{passed} von {results.length} bestanden</Badge>
          </div>
        )}
      </div>
      {!pending && <ul className="divide-y divide-border">
        {results.map(({ label, detail, ok }) => (
          <li key={label} className="flex items-start gap-3 p-5">
            {ok ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" /> : <CircleX className="mt-0.5 size-5 shrink-0 text-danger" />}
            <div className="min-w-0">
              <h4 className="font-medium"><span className="sr-only">{ok ? "Bestanden" : "Fehlgeschlagen"} – </span>{label}</h4>
              <p className="text-sm text-muted [overflow-wrap:anywhere]">{detail}</p>
            </div>
          </li>
        ))}
      </ul>}
    </Card>
    <Card className="p-5">
      <Stack>
        <Row>
          <h2 className="text-lg font-semibold">Testereignisse</h2>
          <Button variant="secondary" onClick={() => setOpen(true)}>Eintrag hinzufügen</Button>
        </Row>
        {!records.length && <p className="text-sm text-muted">Noch keine Testereignisse.</p>}
        {records.map(record => (
          <Row key={record.id}>
            <span className="break-all">{record.data.message || record.data.event || record.data.name}</span>
            <time className="text-sm text-muted" dateTime={record.createdAt}>{new Date(record.createdAt).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}</time>
          </Row>
        ))}
      </Stack>
    </Card>
    <Modal title="Testeintrag hinzufügen" open={open} onOpenChange={setOpen}
      footer={<Button disabled={pending || !message.trim()} onClick={save}>Speichern</Button>}>
      <Input label="Nachricht" value={message} onChange={setMessage} maxLength={120} />
    </Modal>
    </Stack>
  );
}
