"use client";

import { useCallback, useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import type { MediaFolder } from "@/lib/collection-appearance";
import type { MediaItem } from "@/lib/kern-types";
import { useOptionalKern } from "./kern-provider";

/* Tiny shared store for the media list: one fetch, shared by picker, library and fields. */

/** The list belongs to one site; switching sites client-side must never show another site's files. */
let cachedSite: string | null = null;
let activeSite: string | null = null;
let items: MediaItem[] | null = null;
let folders: MediaFolder[] | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function reloadMedia() {
  const requestedFor = activeSite;
  const json = (url: string) => fetch(url, { cache: "no-store", headers: { "x-kern-site": requestedFor ?? "" } }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.statusText))));
  const request = Promise.all([json("/api/media/list"), json("/api/media/list?folders=styled")])
    .then(([data, folderList]: [MediaItem[], MediaFolder[]]) => {
      if (requestedFor !== activeSite || request !== loading) return; // the site changed while loading
      cachedSite = requestedFor;
      items = data;
      folders = folderList;
      emit();
    })
    .catch(() => {})
    .finally(() => {
      if (request === loading) loading = null;
    });
  loading = request;
  return request;
}

/** A file from the last loaded list (e.g. right after an upload). */
export function mediaItemByName(name: string) {
  return items?.find((item) => item.name === name) ?? null;
}

/** Keeps the module in step with the site on screen and forgets another site's list. */
function useActiveSite() {
  const siteId = useOptionalKern()?.site.id ?? null;
  useLayoutEffect(() => {
    if (activeSite === siteId) return;
    activeSite = siteId;
    loading = null;
    if (cachedSite !== siteId) {
      items = null;
      folders = null;
    }
  }, [siteId]);
  return siteId;
}

export function useMedia() {
  const siteId = useActiveSite();
  const data = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => (cachedSite === siteId ? items : null),
    () => null,
  );
  useEffect(() => {
    if ((items === null || cachedSite !== siteId) && !loading) void reloadMedia();
  }, [siteId]);
  const reload = useCallback(() => reloadMedia(), []);
  return { items: data, loading: data === null, reload };
}

/** Folder paths of the media library ("Team", "Team/Portraits"), loaded together with the files. */
export function useMediaFolders() {
  const siteId = useActiveSite();
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => (cachedSite === siteId ? folders : null),
    () => null,
  );
}

/** Uploads files and refreshes the list. Returns the stored names. */
export async function uploadMedia(files: File[], folder?: string) {
  const form = new FormData();
  for (const file of files) form.append("file", file);
  if (folder) form.append("folder", folder);
  const res = await fetch("/api/media/upload", { method: "POST", body: form, headers: { "x-kern-site": activeSite ?? "" } });
  const data = (await res.json()) as { ok: boolean; names?: string[]; error?: string };
  if (!data.ok) throw new Error(data.error ?? "Hochladen fehlgeschlagen.");
  await reloadMedia();
  return data.names ?? [];
}
