"use client";

import { SettingsActions } from "./settings-actions";

import { useEffect, useRef, useState, useTransition } from "react";
import { Braces, Inbox, Loader2, Mail, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/field";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { TagInput } from "@/components/ui/tag-input";
import { toast } from "@/components/ui/toast";
import { Switch } from "@/components/ui/toggles";
import { builtinVariables, cleanLabel, fillTemplate, notificationSubject, sampleFormData } from "@/lib/form-template";
import type { FormDef } from "@/lib/kern-types";
import { cn } from "@/lib/utils";
import { saveFormSettings, sendTestFormMail, type FormSettingsInput } from "@/server/actions/forms";

import { SettingsRow, SettingsSection } from "./settings-ui";

type Variable = { name: string; label: string };

/** Per form: e-mail notification and the prefilled "Per Mail antworten" mail. */
export function FormsSettings({
  forms,
  settings,
  sender,
  siteName,
  canEdit,
}: {
  forms: FormDef[];
  settings: Record<string, FormSettingsInput>;
  sender: string;
  siteName: string;
  canEdit: boolean;
}) {
  const [saved, setSaved] = useState(() => Object.fromEntries(forms.map(({ key }) =>
    [key, settings[key] ?? { notify: false, recipients: [], subject: "", replySubject: "", replyBody: "" }]
  )) as Record<string, FormSettingsInput>);
  const [drafts, setDrafts] = useState(saved);
  const [pending, startTransition] = useTransition();
  const changed = forms.filter(({ key }) => JSON.stringify(drafts[key]) !== JSON.stringify(saved[key]));

  function save() {
    startTransition(async () => {
      for (const { key, label } of changed) {
        const result = await saveFormSettings(key, drafts[key]);
        if (!result.ok) {
          toast.error(label + " nicht gespeichert", { description: result.error });
          return;
        }
        setSaved(previous => ({ ...previous, [key]: drafts[key] }));
      }
      toast.success("Formulare gespeichert");
    });
  }

  // Jump to the form the user came from (/settings?tab=forms#form-kontakt).
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, []);

  if (forms.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Inbox}
          title="Keine Formulare eingerichtet"
          description="Formulare werden in der kern.config.yaml der Website unter „forms“ beschrieben."
        />
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {canEdit && <SettingsActions>
        <Button onClick={save} disabled={pending || !changed.length}>
          {pending && <Loader2 className="animate-spin" />} Speichern
        </Button>
      </SettingsActions>}
      {forms.map((form) => (
        <FormCard
          key={form.key}
          firstReply={form === forms.find((entry) => entry.fields.some((f) => f.type === "email"))}
          form={form}
          values={drafts[form.key]}
          saved={saved[form.key]}
          pending={pending}
          setValues={value => setDrafts(previous => ({ ...previous, [form.key]: value }))}
          sender={sender.replace(/"/g, "")}
          siteName={siteName}
          canEdit={canEdit}
        />
      ))}
    </div>
  );
}

function FormCard({
  firstReply,
  form,
  values, saved, pending, setValues,
  sender,
  siteName,
  canEdit,
}: {
  firstReply: boolean;
  form: FormDef;
  values: FormSettingsInput;
  saved: FormSettingsInput;
  pending: boolean;
  setValues: (value: FormSettingsInput) => void;
  sender: string;
  siteName: string;
  canEdit: boolean;
}) {
  const [tagKey, setTagKey] = useState(0);
  const [testing, startTest] = useTransition();
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);
  const set = (patch: Partial<FormSettingsInput>) => setValues({ ...values, ...patch });

  const fieldVariables: Variable[] = form.fields.filter((f) => f.type !== "boolean").map((f) => ({ name: f.name, label: cleanLabel(f.label) }));
  const sample = { form, data: sampleFormData(form), siteName };
  const hasEmailField = form.fields.some((f) => f.type === "email");
  const notifySubject = notificationSubject(values.subject, sample);
  const replySubject = fillTemplate(values.replySubject, sample, { singleLine: true }) || `Re: ${notifySubject}`;
  const replyBody = fillTemplate(values.replyBody, sample);

  function sendTest() {
    startTest(async () => {
      const result = await sendTestFormMail(form.key, values);
      if (!result.ok) {
        toast.error("Testmail nicht gesendet", { description: result.error });
        return;
      }
      toast.success("Testmail gesendet", { description: `An ${result.data.recipients.join(", ")}` });
    });
  }

  function reset() {
    setValues(saved);
    setTagKey((k) => k + 1);
  }

  return (
    <section id={`form-${form.key}`} className="scroll-mt-28">
      <fieldset disabled={!canEdit || pending} className="flex min-w-0 flex-col gap-6">
        <SettingsSection title={form.label}>
          <SettingsRow compact icon={Mail} label="E-Mail-Benachrichtigungen" description="Sendet neue Formularnachrichten per E-Mail an die angegebenen Empfänger.">
            <Switch label="Per E-Mail benachrichtigen" checked={values.notify} onCheckedChange={(notify) => set({ notify })}
              disabled={!canEdit || pending} className="[&>span:first-child]:sr-only" />
          </SettingsRow>
          {/* Notification */}
          {values.notify && (
            <div className="flex flex-col gap-6 px-6 py-6">
              <div id={`recipients-${form.key}`}><TagInput
                key={tagKey}
                label="Empfänger"
                description="Jede neue Nachricht geht an diese Adressen. Adresse eintippen und Enter drücken."
                defaultValue={values.recipients}
                onValueChange={(recipients) => set({ recipients })}
              /></div>
              <TemplateInput id={`subject-${form.key}`}
                label="Betreff der Benachrichtigung"
                value={values.subject}
                onChange={(subject) => set({ subject })}
                variables={fieldVariables}
                example={notifySubject}
                placeholder={notifySubject}
                hint="Über „Platzhalter“ kommen Angaben aus dem Formular in den Betreff, z. B. der Name."
              />
              <div className="flex flex-col gap-1 rounded-xl bg-subtle px-4 py-3 text-sm">
                <span className="text-muted [overflow-wrap:anywhere]">
                  Absender: <span className="text-foreground">{sender}</span>
                </span>
                <span className="text-muted">
                  {hasEmailField
                    ? "Nicht auf die Benachrichtigung antworten, sie kommt von kerncms. Jede Mail hat einen Knopf „Antworten an …“, der eine neue Mail an den Besucher öffnet."
                    : "Die Mail kommt von kerncms. Das Formular hat kein E-Mail-Feld, deshalb gibt es keinen Knopf zum Antworten."}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button id={`test-${form.key}`} variant="secondary" size="sm" onClick={sendTest} disabled={testing || values.recipients.length === 0}>
                  {testing ? <Loader2 className="animate-spin" /> : <Send />}
                  Testmail senden
                </Button>
                <span className="text-sm text-muted">Mit Beispielwerten und den Einstellungen von oben, auch ungespeichert.</span>
              </div>
            </div>
          )}

        </SettingsSection>

        {hasEmailField && (
          <SettingsSection id={firstReply ? "reply" : undefined} title="Antwortvorlage" description="Wenn du auf „Antworten“ klickst, öffnet sich die Vorlage in deinem Mailprogramm. Du kannst sie vor dem Senden anpassen.">
            <div className="flex min-w-0 flex-col gap-6 p-6">
              <TemplateInput id={`reply-subject-${form.key}`}
                label="Betreff"
                value={values.replySubject}
                onChange={(replySubject) => set({ replySubject })}
                variables={[...fieldVariables, ...builtinVariables]}
                placeholder={`Re: ${notifySubject}`}
              />
              <TemplateInput id={`reply-body-${form.key}`}
                multiline
                label="Nachricht"
                value={values.replyBody}
                onChange={(replyBody) => set({ replyBody })}
                variables={[...fieldVariables, ...builtinVariables]}
                placeholder={"Guten Tag,\n\nvielen Dank für Ihre Anfrage …"}
              />
              <MailPreview subject={replySubject} body={replyBody} />
            </div>
          </SettingsSection>
        )}

        {/* Save bar, only when something changed */}
        {canEdit && dirty && (
          <div className="flex flex-wrap items-center justify-end gap-3">
            <span className="mr-auto text-sm text-muted">Ungespeicherte Änderungen</span>
            <Button variant="ghost" size="sm" onClick={reset}>
              Verwerfen
            </Button>
          </div>
        )}
      </fieldset>
    </section>
  );
}

/** Input or textarea with a "Platzhalter" menu that inserts {feld} at the cursor. */
function TemplateInput({
  id,
  label,
  value,
  onChange,
  variables,
  example,
  hint,
  placeholder,
  multiline,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  variables: readonly Variable[];
  example?: string;
  hint?: string;
  placeholder?: string;
  multiline?: boolean;
}) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const fields = variables.filter((v) => !builtinVariables.some((b) => b.name === v.name));
  const builtins = variables.filter((v) => builtinVariables.some((b) => b.name === v.name));

  function insert(name: string) {
    const el = ref.current;
    const token = `{${name}}`;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <div id={id} className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-[15px] font-medium">{label}</span>
        <Menu>
          <MenuTrigger className="-my-1 flex h-7 items-center gap-1.5 rounded-md px-2 text-sm text-muted transition-colors outline-none hover:bg-subtle hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent data-popup-open:bg-subtle">
            <Braces className="size-3.5" />
            Platzhalter
          </MenuTrigger>
          <MenuContent className="w-72">
            <MenuLabel>Aus dem Formular</MenuLabel>
            {fields.map((v) => (
              <MenuItem key={v.name} onClick={() => insert(v.name)}>
                <span className="flex-1 truncate">{v.label}</span>
                <span className="font-mono text-xs text-muted">{`{${v.name}}`}</span>
              </MenuItem>
            ))}
            {builtins.length > 0 && (
              <>
                <MenuSeparator />
                <MenuLabel>Allgemein</MenuLabel>
                {builtins.map((v) => (
                  <MenuItem key={v.name} onClick={() => insert(v.name)}>
                    <span className="flex-1 truncate">{v.label}</span>
                    <span className="font-mono text-xs text-muted">{`{${v.name}}`}</span>
                  </MenuItem>
                ))}
              </>
            )}
          </MenuContent>
        </Menu>
      </div>
      {multiline ? (
        <Textarea ref={ref} rows={6} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />
      ) : (
        <Input ref={ref} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />
      )}
      {value && example ? (
        <p className="truncate text-sm text-muted">
          Wird zu: <span className="text-foreground">{example}</span>
        </p>
      ) : !value && hint ? (
        <p className="text-sm text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

function MailPreview({ subject, body }: { subject: string; body: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="text-[15px] font-medium">Vorschau mit Beispieldaten</span>
      <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-border bg-subtle/40">
        <div className="flex flex-col gap-0.5 border-b border-border px-4 py-3 text-sm">
          <span className="text-muted">An: erika@example.com</span>
          <span className="font-medium [overflow-wrap:anywhere]">{subject}</span>
        </div>
        <p className={cn("flex-1 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]", !body && "text-muted italic")}>{body || "Leere Nachricht"}</p>
      </div>
    </div>
  );
}
