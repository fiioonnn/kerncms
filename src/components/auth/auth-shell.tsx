import {
  AlignLeft, ArrowLeft, ArrowUpRight, Check, ChevronDown, ChevronUp,
  CloudUpload, Ellipsis, FileCog, Files, Globe, ImageIcon, Library,
  Link2, Monitor, MousePointer2, Rows3, SearchCheck, Smartphone, Tablet, Type, Wheat,
} from "lucide-react";
import { cn } from "@/lib/utils";

/** Brand mark (public/logo-mark.svg) plus the name set in Geist, bold and lower case. */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center", className)} style={{ gap: size * 0.3 }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG mark */}
      <img src="/logo-mark.svg" alt="" width={size} height={size} className="shrink-0 dark:invert" />
      <span className="leading-none font-bold tracking-tight lowercase" style={{ fontSize: size * 0.78 }}>
        kerncms
      </span>
    </span>
  );
}

/** Stylised preview of editing a page, drawn with markup so it stays crisp and light. */
function EditorIllustration() {
  return (
    <div aria-hidden className="relative w-full select-none">
      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-popover">
        <div className="flex items-center gap-3 border-b border-border p-3 text-muted">
          <ArrowLeft className="size-4" />
          <span className="flex items-center gap-3 rounded-lg bg-subtle py-1 pr-3 pl-1">
            <Monitor className="size-6 rounded-md bg-surface p-1 text-accent shadow-card" />
            <Tablet className="size-3.5" />
            <Smartphone className="size-3.5" />
          </span>
          <Ellipsis className="ml-auto size-4" />
          <span className="flex items-center gap-1.5 rounded-lg bg-accent px-2.5 py-2 text-[11px] font-medium text-white">
            <CloudUpload className="size-3.5" /> Veröffentlichen
          </span>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_36%_35px]">
          <div className="bg-[#fffbf3] text-[#502f1e]">
            <div className="flex items-center gap-1.5 px-3 py-4 text-xs font-bold tracking-tight">
              <Wheat className="size-4 text-[#ab6435]" /> Bäckerei Müller
            </div>
            <div className="relative mt-5 border-2 border-accent bg-[#f7ebd8] px-3.5 py-6">
              <span className="absolute -top-5 -left-0.5 rounded-t bg-accent px-2 py-0.5 text-[10px] font-medium text-white">Startbereich</span>
              <p className="font-serif text-[clamp(20px,1.9vw,28px)] leading-tight font-bold tracking-tight">
                Jeden Morgen<br />frisches Brot
              </p>
              <MousePointer2 className="absolute top-[38%] left-[57%] size-6 fill-foreground text-surface drop-shadow" strokeWidth={1.5} />
              <p className="mt-3 text-[11px] leading-relaxed">Mit regionalem Mehl und viel Zeit gebacken. Seit 1962.</p>
              <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#502f1e] px-3 py-2 text-[10px] font-medium text-white">
                Zum Sortiment <ArrowUpRight className="size-3" />
              </span>
            </div>
          </div>
          <div className="border-x border-border text-[11px]">
            <div className="flex items-center gap-1.5 border-b border-border px-2 py-4 font-semibold">
              <ArrowLeft className="size-3" /> Startbereich
            </div>
            <div className="m-2 rounded-lg bg-accent-soft p-2 text-accent ring-1 ring-accent/15">
              <div className="flex items-center gap-1 font-medium">
                <Type className="size-3" /> Überschrift <ChevronUp className="ml-auto size-3" />
              </div>
              <div className="mt-2 rounded-md border border-accent bg-surface p-1.5 leading-relaxed text-foreground">
                Jeden Morgen frisches Brot<span className="inline-block h-3 w-px translate-y-0.5 bg-accent motion-safe:animate-pulse" />
              </div>
            </div>
            {([["Text", AlignLeft], ["Bild", ImageIcon], ["Link", Link2]] as const).map(([label, Icon]) => (
              <div key={label} className="flex items-center gap-1 px-4 py-3 font-medium">
                <Icon className="size-3 text-muted" /> {label} <ChevronDown className="ml-auto size-3 text-muted" />
              </div>
            ))}
          </div>
          <div className="flex flex-col items-center gap-2 py-2 text-muted">
            {[Files, Rows3, FileCog, Globe, Library, SearchCheck].map((Icon, index) => (
              <Icon key={index} className={cn("size-7 rounded-lg p-1.5", Icon === Rows3 && "bg-accent-soft text-accent")} />
            ))}
          </div>
        </div>
      </div>
      <div className="absolute -right-4 -bottom-5 flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-xs font-medium shadow-popover">
        <span className="flex size-5 items-center justify-center rounded-full bg-success-soft text-success">
          <Check className="size-3" strokeWidth={3} />
        </span>
        Entwurf gespeichert
      </div>
    </div>
  );
}

const points = [
  "Seitenbereich mit einem Klick auswählen",
  "Feld rechts aufklappen und Inhalt bearbeiten",
  "Links in der Vorschau per Rechtsklick öffnen",
];

export function AuthShell({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-12 lg:px-16">
        <Logo size={36} className="self-start" />
        <div className="flex flex-1 items-center py-12">
          <div className="mx-auto flex w-full max-w-[420px] flex-col gap-8">
            <div className="flex flex-col gap-2">
              <h1 className="text-[32px] leading-tight font-semibold tracking-tight">{title}</h1>
              {description && <p className="text-base text-muted">{description}</p>}
            </div>
            {children}
          </div>
        </div>
        <p className="text-sm text-muted">Inhalte bleiben in deinem Git-Repository. Keine Passwörter, keine Tracking-Cookies.</p>
      </div>

      <div className="relative hidden overflow-hidden border-l border-border bg-accent-soft/60 lg:flex lg:flex-col lg:items-center lg:justify-center lg:gap-9 lg:px-10 lg:py-12 xl:px-16">
        <div
          aria-hidden
          className="absolute inset-0 opacity-60"
          style={{ backgroundImage: "radial-gradient(circle at 1px 1px, rgb(47 91 234 / 0.14) 1px, transparent 0)", backgroundSize: "22px 22px" }}
        />
        <div className="relative flex w-full max-w-[520px] flex-col gap-3">
          <h2 className="text-2xl font-semibold tracking-tight">Ihre Website im visuellen Editor</h2>
          <ul className="flex flex-col gap-2">
            {points.map((point) => (
              <li key={point} className="flex items-center gap-2.5 text-[15px] text-foreground/80">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-white">
                  <Check className="size-3" strokeWidth={3} />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative w-full max-w-[520px]">
          <EditorIllustration />
        </div>
      </div>
    </div>
  );
}
