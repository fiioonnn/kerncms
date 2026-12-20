"use client";

import { SettingsActions } from "./settings-actions";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, Copy, FileCode2, Globe, KeyRound, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { Tooltip } from "@/components/ui/overlay";
import { Button, buttonStyles } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { TagInput } from "@/components/ui/tag-input";
import { toast } from "@/components/ui/toast";
import { rotatePublicKey, saveAllowedOrigins, writeConnectionFile } from "@/server/actions/forms";
import { SettingsRow, SettingsSection } from "./settings-ui";

const fieldButton = "size-8 gap-1.5 rounded-lg text-sm [&_svg]:size-4";

function CopyField({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center rounded-xl border border-border bg-subtle/60 gap-1 pl-3 pr-1.5 focus-within:ring-2 focus-within:ring-accent/30">
      <input aria-label={label} value={value} readOnly onFocus={event => event.target.select()}
        className="h-11 min-w-0 flex-1 bg-transparent font-mono text-sm outline-none" />
      {children}
      <Tooltip label="Kopieren">
        <Button aria-label={label + " kopieren"} variant="ghost" size="icon" className={fieldButton} onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            toast.success("In die Zwischenablage kopiert");
          } catch {
            toast.error("Kopieren fehlgeschlagen");
          }
        }}>
          <Copy />
        </Button>
      </Tooltip>
    </div>
  );
}

/** How the website talks to kerncms: public key for forms/analytics and the domains allowed to use it. */
export function EmbedSettings({
  publicKey: initialKey,
  allowedOrigins,
  liveUrl,
  cmsUrl,
  connection: initialConnection,
  canEdit,
}: {
  publicKey: string;
  allowedOrigins: string[];
  liveUrl: string | null;
  cmsUrl: string;
  /** kern.public.json in the draft, and what it should say. */
  connection: { file: { url: string; site: string } | null; expected: { url: string; site: string } };
  canEdit: boolean;
}) {
  const [publicKey, setPublicKey] = useState(initialKey);
  const [origins, setOrigins] = useState(allowedOrigins);
  const [saved, setSaved] = useState(allowedOrigins);
  const [file, setFile] = useState(initialConnection.file);
  const [writing, startWrite] = useTransition();
  const expected = { ...initialConnection.expected, site: publicKey };
  const fileState = !file ? "missing" : file.url === expected.url && file.site === expected.site ? "current" : "outdated";
  const [rotating, startRotate] = useTransition();
  const [saving, startSave] = useTransition();
  const dirty = JSON.stringify(origins) !== JSON.stringify(saved);

  return (
    <div className="flex flex-col gap-6">
      <SettingsSection title="Einbindung und Domains">
        <SettingsRow
          id="connection"
          icon={FileCode2}
          label="Verbindung"
          description="Für Formulare und Besucherstatistik."
        >
          <div className="flex flex-wrap items-center gap-3">
            {canEdit && fileState !== "current" && (
              <Button
                disabled={writing}
                onClick={() =>
                  startWrite(async () => {
                    const result = await writeConnectionFile();
                    if (!result.ok) return void toast.error("Nicht eingetragen", { description: result.error });
                    setFile(result.data);
                    toast.success("In die Website eingetragen", { description: "Live nach dem nächsten Veröffentlichen." });
                  })
                }
              >
                {writing ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                {fileState === "outdated" ? "Aktualisieren" : "In die Website eintragen"}
              </Button>
            )}
            {fileState === "current" ? (
              <span className="flex items-center gap-2 text-[15px]">
                <CircleCheck className="size-4 text-success" strokeWidth={2} />
                Eingetragen
              </span>
            ) : (
              <span className="flex items-center gap-2 text-[15px] text-muted">
                <CircleAlert className={fileState === "outdated" ? "size-4 text-warning" : "size-4"} strokeWidth={2} />
                {fileState === "outdated" ? "Veraltet" : "Noch nicht eingetragen"}
              </span>
            )}
          </div>
        </SettingsRow>
        <SettingsRow
          id="public-key"
          icon={KeyRound}
          label="Öffentlicher Schlüssel"
          description="Kann bei Spam erneuert werden."
        >
          <CopyField label="Öffentlicher Schlüssel" value={publicKey}>
            {canEdit && (
              <ConfirmDialog
                trigger={
                  <>
                    {rotating ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                    <span className="sr-only xl:not-sr-only">Neu erzeugen</span>
                  </>
                }
                triggerClassName={buttonStyles({ variant: "ghost", size: "icon", className: fieldButton + " xl:w-auto xl:px-2" })}
                title="Neuen Schlüssel erzeugen?"
                description="Der alte Schlüssel funktioniert sofort nicht mehr. Steht er in kern.public.json, wird die Datei mit aktualisiert; Formulare und Statistik laufen wieder, sobald du veröffentlichst."
                confirmLabel="Neu erzeugen"
                danger
                onConfirm={() =>
                  startRotate(async () => {
                    const result = await rotatePublicKey();
                    if (!result.ok) return void toast.error("Das hat nicht geklappt", { description: result.error });
                    setPublicKey(result.data.publicKey);
                    if (result.data.fileUpdated) setFile({ url: expected.url, site: result.data.publicKey });
                    toast.success("Neuer Schlüssel erzeugt", {
                      description: result.data.fileUpdated ? "kern.public.json ist aktualisiert. Jetzt veröffentlichen." : "Jetzt in der Website eintragen.",
                    });
                  })
                }
              />
            )}
          </CopyField>
        </SettingsRow>
        <SettingsRow id="env" icon={FileCode2} label="Umgebungsvariablen" description="Für die manuelle Einbindung auf dem Webserver.">
          <div className="flex flex-col gap-3">
            {([["env-url", "PUBLIC_KERN_URL", cmsUrl], ["env-site", "PUBLIC_KERN_SITE", publicKey]] as const).map(([id, name, value]) => (
              <div id={id} key={id} className="flex scroll-mt-24 flex-col gap-1.5">
                <span className="font-mono text-sm text-muted">{name}</span>
                <CopyField label={name} value={value} />
              </div>
            ))}
          </div>
        </SettingsRow>
        <SettingsRow id="domain" icon={ShieldCheck} label="Erlaubte Domain" description="Mit und ohne www.">
          <span className="flex items-center gap-2 text-[15px]">
            <Globe className="size-4 text-muted" strokeWidth={1.75} />
            {liveUrl ? <span className="font-mono">{new URL(liveUrl).host}</span> : <span className="text-muted">Keine Live-Adresse eingetragen</span>}
          </span>
        </SettingsRow>
        <SettingsRow id="domains" icon={Globe} label="Weitere Domains" description="Erlaube weiteren Websites, Formulare und Besucherstatistik zu nutzen. Bestätige jede Adresse mit Enter.">
          <div className="flex flex-col gap-3">
            <TagInput placeholder="https://staging.beispiel.de" key={saved.join(",")} defaultValue={origins} onValueChange={setOrigins} />
            {canEdit && (
              <SettingsActions><Button
                disabled={!dirty || saving}
                onClick={() =>
                  startSave(async () => {
                    const result = await saveAllowedOrigins(origins);
                    if (!result.ok) return void toast.error("Nicht gespeichert", { description: result.error });
                    setOrigins(result.data);
                    setSaved(result.data);
                    toast.success("Domains gespeichert");
                  })
                }
              >
                {saving && <Loader2 className="animate-spin" />}
                Speichern
              </Button></SettingsActions>
            )}
          </div>
        </SettingsRow>
      </SettingsSection>
    </div>
  );
}
