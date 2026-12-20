"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { MoveHorizontal, Monitor, RotateCw, Smartphone, Tablet } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { restartPreview, startPreview } from "@/server/actions/site";
import { EditorLoader } from "./editor-loader";

/** Mirrors PreviewState in src/server/preview.ts (as returned by /api/status). */
export type PreviewState = {
  status: "installing" | "starting" | "ready" | "error" | "stopped";
  port: number | null;
  url: string | null;
  phoneUrl: string | null;
  phoneAnywhere: boolean;
  error: string | null;
  log: string[];
  startedAt: number;
};

export const devices = [
  { value: "desktop", label: "Desktop", icon: Monitor, width: undefined },
  { value: "tablet", label: "Tablet", icon: Tablet, width: 820 },
  { value: "mobile", label: "Smartphone", icon: Smartphone, width: 390 },
  { value: "custom", label: "Eigene Breite", icon: MoveHorizontal, width: undefined },
];

/** An editor tab without any input for this long ends itself; the preview stops once no active editor is left. */
export const EDITOR_IDLE_MS = 30 * 60_000;
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "focus"] as const;

/**
 * Starts the site's dev server and polls /api/status: every second until it is ready, then every 10 s.
 * Each poll says this tab is present; closing or leaving the editor sends a beacon, and the server
 * stops the preview once the last editor is gone. If it was stopped while this tab stayed open
 * (e.g. a long-hidden tab), it is started again.
 *
 * After EDITOR_IDLE_MS without input (here or in the preview, see `markActive`), the tab stops polling and
 * leaves; `idle` is then true until `resume()`. Other editors that are still active keep the preview running.
 */
export function usePreview({ onIdle }: { onIdle?: () => void } = {}) {
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const [client] = useState(() => crypto.randomUUID());
  const [idle, setIdle] = useState(false);
  const lastActive = useRef(0);
  const goIdle = useEffectEvent(() => {
    setIdle(true);
    onIdle?.();
  });

  useEffect(() => {
    if (idle) return;
    lastActive.current = Date.now();
    const mark = () => (lastActive.current = Date.now());
    for (const type of ACTIVITY_EVENTS) addEventListener(type, mark, { passive: true });
    const check = setInterval(() => {
      if (Date.now() - lastActive.current > EDITOR_IDLE_MS) goIdle();
    }, 10_000);
    return () => {
      for (const type of ACTIVITY_EVENTS) removeEventListener(type, mark);
      clearInterval(check);
    };
  }, [idle]);

  useEffect(() => {
    const leave = () => navigator.sendBeacon("/api/preview/leave", client);
    addEventListener("pagehide", leave);
    return () => {
      removeEventListener("pagehide", leave);
      leave();
    };
  }, [client]);

  useEffect(() => {
    if (idle) {
      navigator.sendBeacon("/api/preview/leave", client);
      return;
    }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let status: PreviewState["status"] = "starting";
    let restarting = false;

    async function poll() {
      try {
        const res = await fetch("/api/status", { cache: "no-store", headers: { "x-kern-editor": client } });
        if (res.ok) {
          const json = (await res.json()) as { preview?: PreviewState };
          if (!stopped && json.preview) {
            status = json.preview.status;
            setPreview(json.preview);
            if (status === "stopped" && !restarting) {
              restarting = true;
              void startPreview().finally(() => (restarting = false));
            }
          }
        }
      } catch {
        // Network hiccup: try again on the next tick.
      }
      if (!stopped) timer = setTimeout(poll, status === "ready" ? 10_000 : 1000);
    }

    void startPreview().then((result) => {
      if (stopped) return;
      if (result.ok) {
        status = result.data.status;
        setPreview(result.data);
        setStartError(null);
      } else {
        setStartError(result.error);
      }
      void poll();
    });

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [run, client, idle]);

  const restart = async () => {
    setStartError(null);
    setPreview((p) => (p ? { ...p, status: "starting", error: null } : p));
    const result = await restartPreview();
    if (!result.ok) {
      toast.error("Vorschau konnte nicht neu gestartet werden", { description: result.error });
      return;
    }
    setPreview(result.data);
    setRun((n) => n + 1);
  };

  /** Input inside the preview iframe, which the window's own listeners don't see. */
  const markActive = () => (lastActive.current = Date.now());
  const resume = () => {
    setStartError(null);
    setPreview((p) => (p ? { ...p, status: "starting", error: null } : p));
    setIdle(false);
  };

  return { preview, startError, restart, idle, resume, markActive };
}

function LogTail({ lines }: { lines: string[] }) {
  const tail = lines.filter((l) => l.trim()).slice(-8);
  if (tail.length === 0) return null;
  return (
    <pre className="max-h-48 w-[min(40rem,100%)] overflow-auto rounded-xl border border-border bg-surface p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap text-muted">
      {tail.join("\n")}
    </pre>
  );
}

/** One short line about what the dev server is doing, guessed from its latest output. */
function startPhase(status: PreviewState["status"] | undefined, lines: string[]) {
  const last = lines.filter((l) => l.trim()).at(-1)?.toLowerCase() ?? "";
  if (status === "installing") return "Pakete werden installiert…";
  if (/ready in|watching for file changes|local\s+http/.test(last)) return "Fast fertig, die Seite wird geladen…";
  if (/\[content\]/.test(last)) return "Inhalte werden eingelesen…";
  if (/\[types\]|\[vite\]|optimiz/.test(last)) return "Website wird vorbereitet…";
  return "Server wird gestartet…";
}

/** Full-page loader while the preview server starts, or its error with a restart button. */
export function PreviewLoader({
  preview,
  startError,
  visible,
  title,
  onRestart,
  canRestart,
  idle,
  onResume,
}: {
  preview: PreviewState | null;
  startError: string | null;
  visible: boolean;
  /** Overrides the title, e.g. while switching pages. */
  title?: string;
  onRestart: () => void;
  canRestart: boolean;
  /** Ended after a while without input (see usePreview). */
  idle?: boolean;
  onResume?: () => void;
}) {
  if (idle) {
    return (
      <EditorLoader
        visible
        title="Editor beendet"
        detail={`Nach ${EDITOR_IDLE_MS / 60_000} Minuten ohne Aktivität wurde die Vorschau angehalten. Deine Änderungen bleiben erhalten.`}
        hideBar
      >
        <div className="flex gap-3">
          <Link href="/pages" className={buttonStyles({ variant: "secondary" })}>
            Zurück zu den Seiten
          </Link>
          <Button onClick={onResume}>
            <RotateCw />
            Weiter bearbeiten
          </Button>
        </div>
      </EditorLoader>
    );
  }
  const failed = Boolean(startError) || preview?.status === "error";
  if (failed) {
    return (
      <EditorLoader visible title="Vorschau konnte nicht starten" detail={startError ?? preview?.error ?? "Unbekannter Fehler"} hideBar>
        <LogTail lines={preview?.log ?? []} />
        <div className="flex gap-3">
          <Link href="/pages" className={buttonStyles({ variant: "secondary" })}>
            Zurück zu den Seiten
          </Link>
          {canRestart && (
            <Button onClick={onRestart}>
              <RotateCw />
              Neu starten
            </Button>
          )}
        </div>
      </EditorLoader>
    );
  }

  const status = preview?.status;
  const ready = status === "ready";
  return (
    <EditorLoader
      visible={visible}
      title={title ?? (ready ? "Visueller Editor wird geladen" : status === "installing" ? "Abhängigkeiten werden installiert" : "Vorschau wird gestartet")}
      detail={ready || title ? "Einen Moment…" : startPhase(status, preview?.log ?? [])}
    />
  );
}

/** The site preview in an iframe, centered at the selected viewport width. */
export function PreviewFrame({
  initialWidth = 640,
  src,
  device,
  fluid,
  frameRef,
  onLoad,
  children,
}: {
  src: string | null;
  initialWidth?: number;
  device: string;
  /** Small screens: always full width. */
  fluid: boolean;
  frameRef: React.Ref<HTMLIFrameElement>;
  onLoad: () => void;
  children?: React.ReactNode;
}) {
  const area = useRef<HTMLElement>(null);
  const drag = useRef<{ x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [available, setAvailable] = useState(0);
  const [customWidth, setCustomWidth] = useState(initialWidth);
  const custom = !fluid && device === "custom";
  const max = Math.max(1, available - 48);
  const min = Math.min(320, max);
  const clamp = (value: number) => Math.round(Math.max(min, Math.min(max, value)));
  const width = fluid ? undefined : custom ? clamp(customWidth) : devices.find(d => d.value === device)?.width;

  useEffect(() => {
    const element = area.current!;
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <main
      ref={area}
      className="relative flex min-w-0 flex-1 justify-center overflow-hidden bg-subtle"
      onWheel={event => {
        if (!src || event.ctrlKey || !event.deltaY) return;
        const frame = event.currentTarget.querySelector("iframe");
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? event.currentTarget.clientHeight : 1;
        frame?.contentWindow?.postMessage({ source: "kern-editor", type: "scrollBy", delta: event.deltaY * unit }, new URL(src).origin);
      }}
    >
      <div className="relative h-full w-full bg-surface" style={{ maxWidth: width }}>
        {src && <iframe ref={frameRef} src={src} title="Vorschau der Seite" onLoad={onLoad}
          className={cn("block size-full border-0", dragging && "pointer-events-none")} />}
        {custom && ([-1, 1] as const).map(side => (
          <div
            key={side}
            role="slider"
            tabIndex={0}
            aria-label={side === -1 ? "Breite links anpassen" : "Breite rechts anpassen"}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={width}
            aria-valuetext={width + " Pixel"}
            className={cn("group absolute inset-y-0 flex w-6 cursor-ew-resize touch-none items-center justify-center select-none focus-visible:outline-accent", side === -1 ? "right-full" : "left-full")}
            onPointerDown={event => {
              if (event.button !== 0 || !event.isPrimary) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { x: event.clientX, width: clamp(customWidth) };
              setDragging(true);
            }}
            onPointerMove={event => {
              if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
              setCustomWidth(clamp(drag.current.width + side * 2 * (event.clientX - drag.current.x)));
            }}
            onLostPointerCapture={() => { drag.current = null; setDragging(false); }}
            onKeyDown={event => {
              const step = event.shiftKey ? 50 : 10;
              const next = { ArrowRight: clamp(customWidth) + step, ArrowLeft: clamp(customWidth) - step, Home: min, End: max };
              if (!Object.hasOwn(next, event.key)) return;
              event.preventDefault();
              setCustomWidth(clamp(next[event.key as keyof typeof next]));
            }}
          >
            <span className="h-12 w-1 rounded-full bg-muted/40 group-hover:bg-accent group-focus-visible:bg-accent" />
          </div>
        ))}
        {custom && <output className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-lg border border-border bg-surface px-2 py-1 text-xs whitespace-nowrap tabular-nums shadow-card">{width} px</output>}
      </div>
      {children}
    </main>
  );
}
