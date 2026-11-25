"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Loader2,
  RotateCw,
  Search,
} from "lucide-react";
import { PageSpeedView, PositionsView } from "@/components/seo/google-views";
import { Button, buttonStyles } from "@/components/ui/button";
import { Description, Field, Input, Label } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger, Tooltip } from "@/components/ui/overlay";
import { toast } from "@/components/ui/toast";
import {
  scoreSeo,
  scoreTone,
  type SeoCheck,
  type SeoFacts,
  type SeoStatus,
  type SeoTarget,
} from "@/lib/seo";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/server/action";
import {
  analyzeSeo,
  googlePositions,
  pageSpeedOf,
  saveSeoKeyword,
  type PageSpeedResult,
  type PositionsResult,
} from "@/server/actions/seo";

/** Re-analysis after a change waits this long, so the preview has rebuilt the page. */
const ANALYZE_DELAY = 1200;

/**
 * SEO score of the open page: analyzes the rendered preview whenever `refresh` is called (after a
 * draft write or a preview reload) and re-scores instantly when the focus keyword changes.
 */
type SeoData = {
  name: string;
  facts: SeoFacts | null;
  keyword: string;
  touched: boolean;
  error: string | null;
};
const emptyData = (name: string): SeoData => ({
  name,
  facts: null,
  keyword: "",
  touched: false,
  error: null,
});

export function useSeo(name: string, canEdit: boolean) {
  const [state, setState] = useState<SeoData>(() => emptyData(name));
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const request = useRef(0);
  const nameRef = useRef(name);
  // State of another page counts as empty until its own analysis arrives.
  const current = state.name === name ? state : emptyData(name);
  const forPage = (prev: SeoData, target: string) =>
    prev.name === target ? prev : emptyData(target);

  const analyze = useCallback(async () => {
    const id = ++request.current;
    const target = nameRef.current;
    setLoading(true);
    const result = await analyzeSeo(target);
    if (id !== request.current) return;
    setLoading(false);
    setState((prev) => {
      const base = forPage(prev, target);
      if (!result.ok) return { ...base, error: result.error };
      // The stored keyword, unless it was edited in the meantime.
      return {
        ...base,
        facts: result.data.facts,
        error: null,
        keyword: base.touched ? base.keyword : result.data.keyword,
      };
    });
  }, []);

  /** Schedules an analysis; calls in quick succession run it once. `now` skips the wait. */
  const refresh = useCallback(
    (now = false) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void analyze(), now ? 0 : ANALYZE_DELAY);
    },
    [analyze],
  );

  // Another page: forget pending work of the previous one.
  useEffect(() => {
    nameRef.current = name;
    request.current += 1;
    return () => {
      clearTimeout(timer.current);
      clearTimeout(saveTimer.current);
    };
  }, [name]);

  const setKeyword = (value: string) => {
    setState((prev) => ({
      ...forPage(prev, name),
      keyword: value,
      touched: true,
    }));
    if (!canEdit) return;
    clearTimeout(saveTimer.current);
    const target = name;
    saveTimer.current = setTimeout(() => {
      void saveSeoKeyword(target, value).then((result) => {
        if (!result.ok)
          toast.error("Suchphrase nicht gespeichert", {
            description: result.error,
          });
      });
    }, 600);
  };

  const { facts, keyword, error } = current;
  const report = useMemo(
    () => (facts ? scoreSeo(facts, keyword) : null),
    [facts, keyword],
  );
  return { facts, report, keyword, setKeyword, error, loading, refresh };
}

export type SeoState = ReturnType<typeof useSeo>;

const toneText: Record<SeoStatus, string> = {
  good: "text-success",
  improve: "text-warning",
  problem: "text-danger",
};
const toneStroke: Record<SeoStatus, string> = {
  good: "stroke-success",
  improve: "stroke-warning",
  problem: "stroke-danger",
};

function ScoreRing({ score, small }: { score: number; small?: boolean }) {
  const tone = scoreTone(score);
  const r = 20;
  const c = 2 * Math.PI * r;
  return (
    <div className={cn("relative shrink-0", small ? "size-8" : "size-12")}>
      {/* size-full! beats the button's [&_svg]:size-5 when the ring sits inside the top bar button. */}
      <svg viewBox="0 0 48 48" className="size-full! -rotate-90">
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          strokeWidth={small ? 5 : 4.5}
          className="stroke-subtle"
        />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          strokeWidth={small ? 5 : 4.5}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
          className={cn(
            "transition-[stroke-dashoffset] duration-500",
            toneStroke[tone],
          )}
        />
      </svg>
      <span className={cn("absolute inset-0 flex items-center justify-center font-semibold tabular-nums", small ? (score >= 100 ? "text-[10px]" : "text-xs") : "text-[15px]")}>
        {score}
      </span>
    </div>
  );
}

const StatusIcon = ({ status }: { status: SeoStatus }) => {
  const Icon =
    status === "good"
      ? CircleCheck
      : status === "improve"
        ? CircleDashed
        : CircleAlert;
  return (
    <Icon
      className={cn("mt-0.5 size-4 shrink-0", toneText[status])}
      strokeWidth={2}
    />
  );
};

/** One check. Open ones show what to do; fulfilled ones fit on one line, details on hover. */
function CheckRow({
  check,
  onTarget,
}: {
  check: SeoCheck;
  onTarget: (target: SeoTarget) => void;
}) {
  const done = check.status === "good";
  const body = (
    <>
      <StatusIcon status={check.status} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          className={cn("text-sm font-medium", done && "truncate font-normal")}
        >
          {check.title}
        </span>
        {!done && (
          <span className="text-sm leading-snug text-muted">
            {check.detail}
          </span>
        )}
      </span>
      {check.target && (
        <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted" />
      )}
    </>
  );
  const className = cn(
    "-mx-2 flex w-[calc(100%+1rem)] items-start gap-2.5 rounded-lg px-2 text-left",
    done ? "py-1.5" : "py-2",
  );
  if (!check.target) {
    return (
      <div className={className} title={done ? check.detail : undefined}>
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      title={done ? check.detail : undefined}
      onClick={() => onTarget(check.target!)}
      className={cn(
        className,
        "transition-colors outline-none hover:bg-subtle focus-visible:ring-2 focus-visible:ring-accent",
      )}
    >
      {body}
    </button>
  );
}

const order: Record<SeoStatus, number> = { problem: 0, improve: 1, good: 2 };

/** Calls a server action when `key` changes; drops answers that arrive after the next change. */
function useLoad<T>(
  key: string | null,
  load: (fresh: boolean) => Promise<ActionResult<T>>,
) {
  const [result, setResult] = useState<{
    key: string;
    data: T | null;
    error: string | null;
  } | null>(null);
  const [run, setRun] = useState({ n: 0, fresh: false });
  const call = useEffectEvent((fresh: boolean) => load(fresh));

  useEffect(() => {
    if (key === null) return;
    let stale = false;
    void call(run.fresh).then((r) => {
      if (!stale)
        setResult({
          key,
          data: r.ok ? r.data : null,
          error: r.ok ? null : r.error,
        });
    });
    return () => {
      stale = true;
    };
  }, [key, run]);

  const current = key !== null && result?.key === key ? result : null;
  const reload = () => {
    setResult(null);
    setRun((r) => ({ n: r.n + 1, fresh: true }));
  };
  return { current, reload };
}

function Loading({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted">
      <Loader2 className="size-4 shrink-0 animate-spin" />
      {children}
    </p>
  );
}

function SectionHead({
  title,
  note,
  action,
}: {
  title: string;
  note: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="text-base font-semibold">{title}</h3>
        <span className="text-sm text-muted">{note}</span>
      </div>
      {action}
    </div>
  );
}

/** PageSpeed of the live page: scores and loading times as Google measures them. */
function SpeedSection({ name }: { name: string }) {
  const { current, reload } = useLoad<PageSpeedResult>(name, (fresh) =>
    pageSpeedOf(name, fresh),
  );
  let content: React.ReactNode;
  if (!current)
    content = (
      <Loading>
        Google misst die Live-Seite. Das dauert bis zu 30 Sekunden…
      </Loading>
    );
  else if (current.error || !current.data)
    content = (
      <p className="text-sm text-danger">
        {current.error ?? "Die Messung ist fehlgeschlagen."}
      </p>
    );
  else if (current.data.state === "off")
    content = (
      <p className="text-sm text-muted">
        PageSpeed ist nicht eingerichtet. Dafür muss PAGESPEED_API_KEY auf dem
        Server gesetzt sein.
      </p>
    );
  else if (current.data.state === "no-url")
    content = (
      <p className="text-sm text-muted">
        Für diese Website ist keine Live-Adresse hinterlegt.
      </p>
    );
  else content = <PageSpeedView data={current.data.data} columns={2} />;

  const measured =
    current?.data?.state === "ok"
      ? new Date(current.data.data.fetchedAt)
      : null;
  return (
    <section className="flex flex-col gap-3 border-t border-border pt-5">
      <SectionHead
        title="Ladezeit & Qualität"
        note={
          measured
            ? `Live-Seite, gemessen ${measured.toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}`
            : "Live-Seite, gemessen von Google PageSpeed"
        }
        action={
          current?.data?.state === "ok" || current?.error ? (
            <Tooltip label="Neu messen">
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 rounded-lg"
                aria-label="Neu messen"
                onClick={reload}
              >
                <RotateCw className="size-4" />
              </Button>
            </Tooltip>
          ) : null
        }
      />
      {content}
    </section>
  );
}

/** Where the site shows up for the focus keyword: normal Google results and Google Maps. */
function PositionSection({ keyword }: { keyword: string }) {
  // Waits until typing stops, so not every keystroke becomes a (billed) search.
  const [phrase, setPhrase] = useState(keyword.trim());
  useEffect(() => {
    const t = setTimeout(
      () => setPhrase(keyword.replace(/\s+/g, " ").trim()),
      1500,
    );
    return () => clearTimeout(t);
  }, [keyword]);
  const active = phrase.length >= 2 ? phrase : null;
  const { current } = useLoad<PositionsResult>(active, () =>
    googlePositions(phrase),
  );

  let content: React.ReactNode;
  if (!active)
    content = (
      <p className="text-sm text-muted">
        Trag oben eine Fokus-Suchphrase ein, dann steht hier der Platz bei
        Google.
      </p>
    );
  else if (!current) content = <Loading>Suche bei Google…</Loading>;
  else if (current.error || !current.data)
    content = (
      <p className="text-sm text-danger">
        {current.error ?? "Die Suche ist fehlgeschlagen."}
      </p>
    );
  else if (current.data.state === "no-url")
    content = (
      <p className="text-sm text-muted">
        Für diese Website ist keine Live-Adresse hinterlegt. Ohne sie lässt sich
        die Position nicht ermitteln.
      </p>
    );
  else
    content = (
      <PositionsView search={current.data.search} maps={current.data.maps} />
    );

  return (
    <section className="flex flex-col gap-3 border-t border-border pt-5">
      <SectionHead
        title="Position bei Google"
        note={
          active
            ? `Für „${active}“, Stand von heute`
            : "Für die Fokus-Suchphrase"
        }
      />
      {content}
    </section>
  );
}

/** The SEO tab: score, focus keyword, checks, Google position and PageSpeed. */
export function SeoPanel({
  seo,
  name,
  canEdit,
  onTarget,
}: {
  seo: SeoState;
  name: string;
  canEdit: boolean;
  onTarget: (target: SeoTarget) => void;
}) {
  const keywordRef = useRef<HTMLInputElement>(null);
  const [showDone, setShowDone] = useState(false);
  const report = seo.report;
  const { todo, done } = useMemo(() => {
    const checks = report?.checks ?? [];
    return {
      todo: checks
        .filter((c) => c.status !== "good")
        .sort((a, b) => order[a.status] - order[b.status]),
      done: checks.filter((c) => c.status === "good"),
    };
  }, [report]);

  const target = (t: SeoTarget) => {
    if (t.kind === "keyword") keywordRef.current?.focus();
    else onTarget(t);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
      <div className="flex items-center gap-3">
        {report ? (
          <ScoreRing score={report.score} />
        ) : (
          <div className="size-12 shrink-0 animate-pulse rounded-full bg-subtle" />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="text-base font-semibold">SEO-Bewertung</h2>
          <span className="text-sm text-muted">
            {seo.error
              ? "Analyse fehlgeschlagen"
              : !report
                ? "Seite wird analysiert…"
                : todo.length === 0
                  ? "Alles erledigt"
                  : `${todo.length} ${todo.length === 1 ? "Punkt" : "Punkte"} zu verbessern`}
          </span>
        </div>
        <Tooltip label="Neu analysieren">
          <Button
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 rounded-lg"
            aria-label="Neu analysieren"
            disabled={seo.loading}
            onClick={() => seo.refresh(true)}
          >
            {seo.loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RotateCw className="size-4" />
            )}
          </Button>
        </Tooltip>
      </div>

      {seo.error && (
        <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          {seo.error}
        </p>
      )}
      {seo.facts && seo.facts.status >= 400 && (
        <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          Die Vorschau antwortet für diese Seite mit Fehler {seo.facts.status}.
          Die Bewertung ist deshalb nicht aussagekräftig.
        </p>
      )}

      <Field>
        <Label>Fokus-Suchphrase</Label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input
            ref={keywordRef}
            value={seo.keyword}
            onChange={(e) => seo.setKeyword(e.target.value)}
            disabled={!canEdit}
            className="pl-9"
            maxLength={100}
          />
        </div>
        <Description>
          Wonach Kunden bei Google suchen, um diese Seite zu finden.
        </Description>
      </Field>

      {report && (
        <div className="flex flex-col">
          {todo.length > 0 && (
            <section className="flex flex-col pb-2">
              <h3 className="pb-1 text-xs font-semibold tracking-wider text-muted uppercase">
                Zu tun
              </h3>
              {todo.map((check) => (
                <CheckRow key={check.id} check={check} onTarget={target} />
              ))}
            </section>
          )}
          {done.length > 0 && (
            <section className="flex flex-col">
              <button
                type="button"
                aria-expanded={showDone}
                onClick={() => setShowDone((v) => !v)}
                className="-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors outline-none hover:bg-subtle focus-visible:ring-2 focus-visible:ring-accent"
              >
                <CircleCheck
                  className="size-4 shrink-0 text-success"
                  strokeWidth={2}
                />
                <span className="flex-1 font-medium">
                  {done.length} {done.length === 1 ? "Punkt" : "Punkte"} erfüllt
                </span>
                <ChevronDown
                  className={cn(
                    "size-4 text-muted transition-transform",
                    showDone && "rotate-180",
                  )}
                />
              </button>
              {showDone && (
                <div className="flex flex-col pl-6">
                  {done.map((check) => (
                    <CheckRow key={check.id} check={check} onTarget={target} />
                  ))}
                </div>
              )}
            </section>
          )}
          {!seo.keyword.trim() && (
            <p className="pt-2 text-sm text-muted">
              Mit Fokus-Suchphrase prüft die Bewertung auch Titel, Überschrift
              und Text darauf.
            </p>
          )}
        </div>
      )}

      <PositionSection keyword={seo.keyword} />
      <SpeedSection name={name} />
    </div>
  );
}

/** SEO in the editor's top bar: the score as a ring, the full rating in a popover. */
export function SeoButton({
  seo,
  name,
  canEdit,
  onTarget,
}: {
  seo: SeoState;
  name: string;
  canEdit: boolean;
  onTarget: (target: SeoTarget) => void;
}) {
  const [open, setOpen] = useState(false);
  const score = seo.report?.score;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip label="SEO-Bewertung">
        <PopoverTrigger
          aria-label={score === undefined ? "SEO-Bewertung" : `SEO-Bewertung: ${score} von 100`}
          className={buttonStyles({
            variant: "ghost",
            className: cn("gap-2 px-2 sm:pr-3", open && "bg-subtle"),
          })}
        >
          {score !== undefined ? (
            <ScoreRing score={score} small />
          ) : (
            <span className="flex size-8 items-center justify-center">
              <Loader2 className="size-4 animate-spin text-muted" />
            </span>
          )}
          <span className="text-sm font-medium max-sm:hidden">SEO</span>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent className="flex max-h-[min(44rem,calc(100dvh-5.5rem))] w-[26rem] max-w-[calc(100vw-1rem)] flex-col">
        <SeoPanel
          seo={seo}
          name={name}
          canEdit={canEdit}
          onTarget={(target) => {
            setOpen(false);
            onTarget(target);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
