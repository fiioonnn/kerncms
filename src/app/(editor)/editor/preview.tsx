"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Monitor, RotateCw, Smartphone, Tablet } from "lucide-react";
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
];

/** An editor tab without any input for this long ends itself; the preview stops once no active editor is left. */
export const EDITOR_IDLE_MS = 5 * 60_000;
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

/** The site preview in an iframe, full width on desktop or framed at the device width. */
export function PreviewFrame({
  src,
  device,
  fluid,
  frameRef,
  onLoad,
  children,
}: {
  src: string | null;
  device: string;
  /** Small screens: always full width. */
  fluid: boolean;
  frameRef: React.Ref<HTMLIFrameElement>;
  onLoad: () => void;
  children?: React.ReactNode;
}) {
  const width = fluid ? undefined : devices.find((d) => d.value === device)?.width;
  return (
    <main className={cn("relative flex min-w-0 flex-1 justify-center overflow-hidden bg-subtle", width && "p-6")}>
      <div
        className={cn(
          "h-full w-full overflow-hidden bg-surface",
          width && "rounded-[1.75rem] border-[6px] border-foreground/90 shadow-popover",
        )}
        style={width ? { maxWidth: width + 12 } : undefined}
      >
        {src && <iframe ref={frameRef} src={src} title="Vorschau der Seite" onLoad={onLoad} className="block size-full border-0" />}
      </div>
      {children}
    </main>
  );
}
