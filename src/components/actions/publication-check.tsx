"use client";

import { useEffect, useState } from "react";
import { checkPublication, incomingDiff } from "@/server/actions/site";

const labels = { A: "Neu", D: "Gelöscht", M: "Geändert", R: "Umbenannt" };

function ChangedFile({ live, file, original, status, source }: { source: string; live: string; file: string; original?: string; status: keyof typeof labels }) {
  const [patch, setPatch] = useState<string>();
  return (
    <li>
      <details onToggle={async event => {
        if (!event.currentTarget.open || patch !== undefined) return;
        try {
          const result = await incomingDiff(live, file);
          setPatch(result.ok ? result.data : result.error);
        } catch {
          setPatch("Vergleich konnte nicht geladen werden.");
        }
      }}>
        <summary className="cursor-pointer break-all py-1 hover:text-accent">
          <span className="mr-3 text-muted">{source} · {labels[status]}</span>{original && original + " → "}{file}
        </summary>
        <pre className="overflow-auto rounded-lg bg-surface p-3 text-xs">{patch ?? "Vergleich wird geladen …"}</pre>
      </details>
    </li>
  );
}

export function usePublicationCheck(key: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; attempt: number; result: Awaited<ReturnType<typeof checkPublication>> }>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    checkPublication().then(result => {
      if (active) setState({ key, attempt, result });
    }).catch(() => {
      if (active) setState({ key, attempt, result: { ok: false, error: "Git-Prüfung fehlgeschlagen." } });
    });
    return () => { active = false; };
  }, [key, attempt]);
  const result = state?.key === key && state.attempt === attempt ? state.result : undefined;
  const data = result?.ok ? result.data : undefined;
  const incoming = data && data.changes.length + data.hidden > 0;
  const retry = () => setAttempt(n => n + 1);
  const notice = !key ? null : !result ? <p role="status" className="text-sm text-muted">Git-Branches werden geprüft …</p>
    : !result.ok ? <div role="alert" className="text-sm text-danger">{result.error} <button type="button" className="underline" onClick={retry}>Erneut prüfen</button></div>
    : incoming && data ? (
      <div className="rounded-xl border border-border bg-subtle p-4 text-sm">
        <p className="font-medium">Neue Änderungen auf GitHub oder im Live-Branch</p>
        <p className="mt-1 text-muted">Diese Änderungen werden beim Veröffentlichen übernommen.</p>
        <ul className="mt-2 max-h-36 overflow-y-auto">
          {data.changes.map(c => <ChangedFile key={c.ref + c.file} live={c.ref} {...c} />)}
          {!!data.hidden && <li>Weitere geschützte Dateien ({data.hidden})</li>}
        </ul>
      </div>
    ) : null;
  return { notice, retry, live: data?.revision, incoming, blocked: !!key && !data };
}
