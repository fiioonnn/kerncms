"use client";

import { SettingsActions } from "./settings-actions";

import { Tooltip } from "@/components/ui/overlay";
import { useEffect, useId, useState, useTransition } from "react";
import { BarChart3, ExternalLink, Globe, Loader2, RotateCcw, ShieldCheck, Type, UserSearch, type LucideIcon } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { Switch } from "@/components/ui/toggles";
import { updateSiteSettings } from "@/server/actions/site";
import type { Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { SettingsRow, SettingsSection } from "./settings-ui";

type Values = { name: string; liveUrl: string; requireApproval: boolean; analyticsEnabled: boolean; analyticsPersonal: boolean };

function ToggleRow({ id, icon: Icon, children }: { id: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <div id={id} className="flex items-start gap-4 px-6 py-5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-subtle text-muted">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">{children}</div>
    </div>
  );
}

export function GeneralSettings({ initial, permissions }: { initial: Values; permissions: Permission[] }) {
  const general = permissions.includes("settings.general");
  const approval = permissions.includes("settings.approval");
  const analytics = permissions.includes("settings.analytics");
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const nameId = useId();
  const urlId = useId();
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);
  const set = (patch: Partial<Values>) => setValues((v) => ({ ...v, ...patch }));
  const urlInvalid = Boolean(error && /Adresse/.test(error));
  const validUrl = /^https?:\/\/\S+\.\S+/.test(values.liveUrl);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await updateSiteSettings(values);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(values);
      toast.success("Einstellungen gespeichert");
    });
  }

  return (
    <form
      id="general-settings" className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {general && (
        <SettingsSection id="website" title="Website" description="Wie die Website im CMS heißt und wo sie live erreichbar ist.">
          <SettingsRow id="website-name" icon={Type} label="Name" htmlFor={nameId} description="Erscheint in der Seitenleiste, in Mails und im Website-Wechsler.">
            <Input id={nameId} value={values.name} onChange={(e) => set({ name: e.target.value })} />
          </SettingsRow>
          <SettingsRow
            icon={Globe}
            id="live-url" label="Live-Adresse"
            htmlFor={urlId}
            description="Die öffentliche Adresse, beginnend mit https://. Für „Live ansehen“ und die Statistik."
          >
            <div className="flex gap-2">
              <Input
                id={urlId}
                type="url"
                value={values.liveUrl}
                onChange={(e) => set({ liveUrl: e.target.value })}
                aria-invalid={urlInvalid || undefined}
                className={cn("min-w-0 flex-1", urlInvalid && "border-danger")}
              />
              <Tooltip label="Live-Adresse öffnen">
                <a
                  href={validUrl ? values.liveUrl : undefined}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Live-Adresse öffnen"
                  aria-disabled={!validUrl}
                  className={buttonStyles({ variant: "secondary", size: "icon", className: cn("size-11 shrink-0", !validUrl && "pointer-events-none opacity-40") })}
                >
                  <ExternalLink />
                </a>
              </Tooltip>
            </div>
          </SettingsRow>
        </SettingsSection>
      )}

      {(approval || analytics) && (
        <SettingsSection id="publishing" title={approval && analytics ? "Veröffentlichung und Statistik" : approval ? "Veröffentlichung" : "Statistik"}>
          {approval && (
            <ToggleRow id="approval" icon={ShieldCheck}>
              <Switch
                label="Freigabe erforderlich"
                description="Änderungen von Redakteuren muss ein Admin freigeben, bevor sie live gehen."
                checked={values.requireApproval}
                onCheckedChange={(checked) => set({ requireApproval: checked })}
              />
            </ToggleRow>
          )}
          {analytics && (
            <ToggleRow id="analytics" icon={BarChart3}>
              <Switch
                label="Besucherstatistik erfassen"
                description="Zählt Besucher, Seitenaufrufe, Herkunft, Verweildauer und Klicks. Ohne Cookies."
                checked={values.analyticsEnabled}
                onCheckedChange={(checked) => set({ analyticsEnabled: checked })}
              />
            </ToggleRow>
          )}
          {analytics && values.analyticsEnabled && (
            <ToggleRow id="personal" icon={UserSearch}>
              <Switch
                label="Personenbezogene Statistik"
                description="Erkennt wiederkehrende Besucher über eine dauerhafte, verschlüsselte Besucher-Kennung und zeigt ihre letzten Besuche. Die IP-Adresse wird dabei nie gespeichert. Nur einschalten, wenn die Besucher eingewilligt haben."
                checked={values.analyticsEnabled && values.analyticsPersonal}
                onCheckedChange={(checked) => set({ analyticsPersonal: checked })}
              />
            </ToggleRow>
          )}
        </SettingsSection>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[15px] text-danger">
          {error}
        </p>
      )}

      <SettingsActions>
        {dirty && <Button aria-label="Zurücksetzen" variant="ghost" type="button" onClick={() => (setValues(saved), setError(null))} disabled={pending}>
          <span className="hidden sm:inline">Zurücksetzen</span><RotateCcw className="sm:hidden" aria-hidden="true" />
        </Button>}
        <Button type="submit" form="general-settings" disabled={!dirty || pending}>
          {pending && <Loader2 className="animate-spin" />}
          Speichern
        </Button>
      </SettingsActions>
    </form>
  );
}
