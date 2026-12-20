"use client";

import { StatusBadge } from "./status-badge";
import { Switch } from "@/components/ui/toggles";
import { CollectionTrail } from "./collection-trail";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ArrowLeft, ChevronDown, EllipsisVertical, Save, Trash2, Undo2 } from "lucide-react";
import { emptyValues, Fields } from "@/components/kern/field-renderer";
import { useCan, useKern } from "@/components/kern/kern-provider";
import { Button, buttonStyles } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/display";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/overlay";
import { toast } from "@/components/ui/toast";
import type { CollectionDef, ContentStatus, EntryValues } from "@/lib/kern-types";
import { refreshStatus } from "@/components/history/use-status";
import { deleteEntry, resetEntryToLive, saveEntry } from "@/server/actions/content";
import { entryTitle } from "./format";

function same(a: EntryValues, b: EntryValues) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Create / edit form generated from the collection's fields. Without `id` it creates a new entry and
 * redirects to it after the first save.
 */
export function CollectionForm({
  collection,
  id,
  initialValues,
  status,
}: {
  collection: CollectionDef;
  id?: string;
  initialValues?: EntryValues;
  status?: ContentStatus;
}) {
  const router = useRouter();
  const editorReturn = useSearchParams().get("editor");
  const { config } = useKern();
  const canEdit = useCan(id ? "entries.edit" : "entries.create");
  const canRestore = useCan("history.restore");
  const canDelete = useCan("entries.delete");
  const [saved, setSaved] = useState<EntryValues>(() => ({ ...emptyValues(collection.fields), ...initialValues }));
  const [values, setValues] = useState<EntryValues>(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Bumped on discard so uncontrolled editors (rich text) remount with the saved values.
  const [version, setVersion] = useState(0);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  const visibility = collection.fields.find((field) => field.type === "boolean" &&
    (field.name === "hidden" || field.name === "visible" || /^auf (der|dieser) website (zeigen|anzeigen)$/i.test(field.label)));
  const dirty = !same(values, saved);
  const restoreAvailable = canRestore && status === "draft" && !dirty && !!id;
  const isNew = !id;
  const listHref = `/collections/${collection.key}`;
  const heading = isNew ? `${collection.singular} anlegen` : entryTitle(collection, values, id) || entryTitle(collection, saved, id);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function save(returnToEditor = false) {
    startTransition(async () => {
      const result = await saveEntry(collection.key, id ?? null, values);
      if (!result.ok) {
        setErrors(result.errors ?? {});
        toast.error("Speichern fehlgeschlagen", { description: result.error });
        return;
      }
      setErrors({});
      setSaved(result.data.values);
      setValues(result.data.values);
      toast.success(`${collection.singular} gespeichert`, {
        description: "Die Änderung liegt im Entwurf und geht mit der nächsten Veröffentlichung live.",
      });
      void refreshStatus();
      if (isNew && returnToEditor && editorReturn) {
        router.replace("/editor?" + new URLSearchParams(editorReturn).toString());
      } else if (isNew) router.replace(`${listHref}/${encodeURIComponent(result.data.id)}`);
      else router.refresh();
    });
  }

  function restore() {
    if (!id || !initialValues || !restoreAvailable) return;
    startTransition(async () => {
      const result = await resetEntryToLive(collection.key, id, initialValues);
      if (!result.ok) return void toast.error("Zurücksetzen fehlgeschlagen", { description: result.error });
      const restored = { ...emptyValues(collection.fields), ...result.data };
      setSaved(restored);
      setValues(restored);
      setErrors({});
      setVersion((v) => v + 1);
      void refreshStatus();
      router.refresh();
      toast.success(`${collection.singular} auf Live-Version zurückgesetzt`);
    });
  }

  function discard() {
    setValues(saved);
    setErrors({});
    setVersion((v) => v + 1);
    toast.success("Änderungen verworfen");
  }

  function remove() {
    if (!id) return;
    startTransition(async () => {
      const result = await deleteEntry(collection.key, id);
      if (!result.ok) return void toast.error("Löschen fehlgeschlagen", { description: result.error });
      setSaved(values);
      toast.success(`„${heading}“ in den Papierkorb verschoben`);
      router.push(listHref);
    });
  }

  return (
    <>
      <CollectionTrail
        collection={collection}
        heading={heading}
        action={(canEdit || (canDelete && !isNew)) && (
          <div role="group" aria-label="Eintrag bearbeiten" className="ml-auto flex items-center gap-2">
            {canEdit && isNew && editorReturn ? (
              <Menu>
                <MenuTrigger disabled={pending} className={buttonStyles({ className: "px-4" })}>
                  <Save />{pending ? "Speichert…" : "Speichern"}<ChevronDown />
                </MenuTrigger>
                <MenuContent>
                  <MenuItem icon={Save} onClick={() => save()}>Speichern</MenuItem>
                  <MenuItem icon={ArrowLeft} onClick={() => save(true)}>Speichern und zurück in den Editor</MenuItem>
                </MenuContent>
              </Menu>
            ) : canEdit && (
              <Button onClick={() => save()} disabled={pending || (!isNew && !dirty)} className="px-4">
                <Save strokeWidth={1.75} aria-hidden />
                {pending ? "Speichert…" : "Speichern"}
              </Button>
            )}
            <Menu>
              <Tooltip label="Mehr">
                <MenuTrigger aria-label="Mehr" disabled={pending}
                  className={buttonStyles({ variant: "secondary", size: "icon" })}>
                  <EllipsisVertical strokeWidth={1.75} />
                </MenuTrigger>
              </Tooltip>
              <MenuContent>
                {canEdit && (
                  <MenuItem icon={Undo2} disabled={!dirty && !restoreAvailable} className="data-disabled:opacity-50"
                    onClick={() => restoreAvailable ? setConfirmRestore(true) : setConfirmDiscard(true)}>
                    {restoreAvailable ? "Auf Live-Version zurücksetzen" : "Änderungen verwerfen"}
                  </MenuItem>
                )}
                {canEdit && canDelete && !isNew && <MenuSeparator />}
                {canDelete && !isNew && (
                  <MenuItem icon={Trash2} danger onClick={() => setConfirmDelete(true)}>
                    {collection.singular} löschen
                  </MenuItem>
                )}
              </MenuContent>
            </Menu>
          </div>
        )}
      />
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6">
        <Card className="min-w-0">
          <CardContent className="py-6">
            {!canEdit && (
              <p className="mb-6 rounded-xl bg-subtle px-4 py-3 text-[15px] text-muted">
                Du kannst diesen Eintrag ansehen, aber nicht bearbeiten.
              </p>
            )}
            <fieldset key={version} disabled={!canEdit || pending} className="min-w-0">
              <Fields
                fields={collection.fields.filter((field) => field !== visibility)}
                values={values}
                errors={errors}
                marks={config.marks}
                onChange={(name, value) => setValues((prev) => ({ ...prev, [name]: value }))}
              />
            </fieldset>
          </CardContent>
        </Card>
        <Card className="max-lg:row-start-1">
          <div className="flex items-center justify-between gap-3 p-5 text-[15px] font-medium">
            Status
            <span aria-live="polite"><StatusBadge status={dirty ? "unsaved" : status ?? "new"} /></span>
          </div>
          {visibility && (
            <div className="border-t border-border p-5">
              <Switch
                label="Auf der Website anzeigen"
                checked={visibility.name === "hidden" ? !values[visibility.name] : Boolean(values[visibility.name])}
                disabled={!canEdit || pending}
                onCheckedChange={(checked) => setValues((prev) => ({
                  ...prev, [visibility.name]: visibility.name === "hidden" ? !checked : checked,
                }))}
              />
              {errors[visibility.name] && <p className="mt-2 text-sm text-danger">{errors[visibility.name]}</p>}
            </div>
          )}
        </Card>
      </div>
      <ConfirmDialog
        open={confirmRestore}
        onOpenChange={setConfirmRestore}
        title={`„${heading}“ auf Live-Version zurücksetzen?`}
        description="Alle gespeicherten Entwurfsänderungen an diesem Eintrag werden verworfen. Andere Einträge bleiben unverändert."
        confirmLabel="Zurücksetzen"
        danger
        onConfirm={restore}
      />
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Änderungen verwerfen?"
        description="Alle Felder werden auf den zuletzt gespeicherten Stand zurückgesetzt."
        confirmLabel="Verwerfen"
        danger
        onConfirm={discard}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`„${heading}“ löschen?`}
        description="Der Eintrag wandert in den Papierkorb und lässt sich dort 30 Tage lang wiederherstellen."
        confirmLabel="Löschen"
        danger
        onConfirm={remove}
      />
    </>
  );
}
