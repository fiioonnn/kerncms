"use client";

import Image from "next/image";
import { Tabs } from "@base-ui/react/tabs";
import { CalendarDays, CircleCheck, Globe, PanelLeft } from "lucide-react";
import { Card } from "@/components/ui/display";

export function PluginGallery({ id, screenshots, name }: { id: string; screenshots?: string[]; name: string }) {
  if (screenshots?.length) return (
    <Card className="min-w-0 overflow-hidden">
      <Tabs.Root defaultValue="0">
        <h2 className="p-5 text-lg font-semibold tracking-tight">Vorschau</h2>
        {screenshots.map((src, index) => (
          <Tabs.Panel key={index} value={String(index)} className="relative aspect-[16/10] bg-subtle">
            <a href={src} target="_blank" rel="noopener noreferrer" aria-label={"Bild " + (index + 1) + " in voller Größe öffnen"}>
              <Image unoptimized fill src={src} alt={name + " – Ansicht " + (index + 1)} className="cursor-zoom-in object-contain" />
            </a>
          </Tabs.Panel>
        ))}
        {screenshots.length > 1 && (
          <Tabs.List aria-label="Vorschaubilder" className="flex justify-center gap-2 p-4">
            {screenshots.map((src, index) => (
              <Tabs.Tab key={index} value={String(index)} aria-label={"Bild " + (index + 1)}
                className="relative aspect-[4/3] w-20 min-w-0 overflow-hidden rounded-lg border border-border opacity-65 hover:opacity-100 data-active:border-accent data-active:opacity-100 data-active:ring-1 data-active:ring-accent">
                <Image unoptimized fill src={src} alt="" className="object-cover" />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        )}
      </Tabs.Root>
    </Card>
  );
  if (id !== "booking" && id !== "test-kit") return null;
  const booking = id === "booking";
  return (
    <Card className="min-w-0 overflow-hidden">
      <Tabs.Root defaultValue="website">
        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <h2 className="text-lg font-semibold tracking-tight">Beispielansichten</h2>
          <Tabs.List aria-label="Beispielansichten" className="flex gap-1 rounded-xl border border-border p-1">
            {([["website", "Website", Globe], ["cms", "kerncms", PanelLeft]] as const).map(([key, title, Icon]) => (
              <Tabs.Tab key={key} value={key} className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted hover:bg-subtle data-active:bg-accent-soft data-active:text-accent">
                <Icon className="size-4" />{title}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </div>
        <div className={booking ? "bg-linear-to-br from-sky-200 to-indigo-400" : "bg-linear-to-br from-violet-950 to-violet-500"}>
          {["website", "cms"].map(view => (
            <Tabs.Panel key={view} value={view} className="flex min-h-72 items-center justify-center p-5 sm:p-8">
              <div className="w-full max-w-sm overflow-hidden rounded-xl bg-white text-sm text-slate-900 shadow-xl">
                <div className="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50 p-3">
                  <span className="size-2 rounded-full bg-slate-300" /><span className="size-2 rounded-full bg-slate-300" /><span className="size-2 rounded-full bg-slate-300" />
                  <span className="ml-2 truncate text-xs text-slate-500">{view === "cms" ? "kerncms" : booking ? "/terminbuchung" : "/plugin-test"}</span>
                </div>
                <div className="grid gap-3 p-5">
                  {view === "website" ? <>
                    <strong className="text-lg">{booking ? "Termin anfragen" : "Plugin-Test"}</strong>
                    {booking ? <>
                      <div className="grid grid-cols-2 gap-2 text-slate-500">
                        {["Name", "E-Mail"].map(label => <span key={label} className="rounded-md border border-slate-200 p-2">{label}</span>)}
                      </div>
                      <span className="flex justify-between rounded-md border border-slate-200 p-2 text-slate-500">Wunschtermin<CalendarDays className="size-4" /></span>
                      <span className="rounded-md border border-slate-200 p-2 text-slate-500">Nachricht</span>
                    </> : <p>Test-Plugin</p>}
                    <span className="rounded-lg bg-blue-600 px-3 py-2 text-center font-medium text-white">{booking ? "Termin anfragen" : "Testereignis senden"}</span>
                  </> : booking ? <>
                    <strong className="text-lg">Terminbuchung</strong>
                    <div className="grid gap-2 rounded-lg border border-slate-200 p-3">
                      <strong>Alex Beispiel</strong>
                      <span>alex@example.org</span>
                      <span className="flex items-center gap-2 text-blue-700"><CalendarDays className="size-4" />12. Juni · Beratung</span>
                    </div>
                  </> : <>
                    <strong className="text-lg">Plugin-Schnittstellen</strong>
                    {["Website", "Testseite", "Seitenbereiche", "Plugin-Speicher"].map(label => (
                      <span key={label} className="flex items-center gap-2"><CircleCheck className="size-4 text-emerald-600" />{label}</span>
                    ))}
                  </>}
                </div>
              </div>
            </Tabs.Panel>
          ))}
        </div>
      </Tabs.Root>
    </Card>
  );
}
