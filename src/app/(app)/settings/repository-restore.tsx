"use client";

import { useState, useTransition } from "react";
import { History, RotateCcw } from "lucide-react";
import { listVersions, restoreRepository } from "@/server/actions/repository";
import { refreshStatus } from "@/components/history/use-status";
import { Button, buttonStyles } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { SettingsRow } from "./settings-ui";

export function RepositoryRestore() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Awaited<ReturnType<typeof listVersions>>>();
  const [target, setTarget] = useState("");
  const versions = result?.ok ? result.data : undefined;
  const selected = versions?.entries.find(v => v.sha === target);

  function load() {
    setTarget("");
    start(async () => setResult(await listVersions()));
  }

  function restore() {
    if (!versions || !selected) return;
    start(async () => {
      const response = await restoreRepository(selected.sha, versions.head, versions.live);
      if (!response.ok) return void toast.error(response.error);
      setResult(undefined);
      setTarget("");
      void refreshStatus();
      toast.success("Version als Entwurf wiederhergestellt");
    });
  }

  return (
    <SettingsRow id="restore-version" icon={History} label="Version wiederherstellen"
      description="Setzt die Git-Dateien im Entwurf auf einen früheren Live-Stand zurück. Die Website bleibt bis zur Veröffentlichung unverändert.">
      <div className="flex min-w-0 flex-col items-start gap-3">
        {versions && <select aria-label="Live-Version" className="h-11 w-full min-w-0 truncate rounded-xl border border-border bg-surface px-3 text-sm" disabled={pending} value={target} onChange={event => setTarget(event.target.value)}>
          <option value="">Version auswählen</option>
          {versions.entries.map(v => <option key={v.sha} value={v.sha}>{new Date(v.date).toLocaleString("de-DE")} · {v.message} · {v.author} ({v.sha.slice(0, 7)})</option>)}
        </select>}
        {result && !result.ok && <p role="alert" className="text-sm text-danger">{result.error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={pending} onClick={load}>{pending ? "Bitte warten …" : versions ? "Aktualisieren" : "Versionen laden"}</Button>
          {selected && !pending && <ConfirmDialog trigger={<><RotateCcw />Zurücksetzen</>} triggerClassName={buttonStyles({ variant: "secondary" })}
            title="Entwurf zurücksetzen?" description={`„${selected.message}“ (${target.slice(0, 7)}) ersetzt alle Git-Dateien dieser Website im Entwurf. Später hinzugefügte Dateien entfallen. Der bisherige Stand bleibt im Git-Verlauf erhalten.`}
            danger confirmLabel="Entwurf zurücksetzen" onConfirm={restore} />}
        </div>
      </div>
    </SettingsRow>
  );
}
