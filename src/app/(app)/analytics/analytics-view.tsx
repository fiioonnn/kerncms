import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChartLine,
  Clock,
  FileText,
  Layers,
  LogOut,
  Mail,
  MonitorSmartphone,
  Phone,
  ShieldCheck,
  Signpost,
  UserSearch,
  type LucideIcon,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { buttonStyles } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/display";
import { formatDuration, numberFormat } from "@/lib/admin-format";
import { cn } from "@/lib/utils";
import type { AnalyticsSummary, Period } from "@/server/analytics";
import { BreakdownCard } from "./breakdown-card";
import { OverviewCard } from "./overview-card";
import { RangeControl } from "./range-control";

const deviceLabels: Record<string, string> = { desktop: "Computer", mobile: "Smartphone", tablet: "Tablet" };
const regionNames = new Intl.DisplayNames(["de"], { type: "region" });
const dateTime = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const WEEKDAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const dayLabel = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" });

/** Wording that depends on the chosen period. */
function periodTexts(period: Period) {
  if (period === "today") {
    return { span: "heute", current: "Heute", previous: "Gestern", compare: "Im Vergleich zu gestern bis zur gleichen Uhrzeit", per: "pro Stunde, heute" };
  }
  if (period === "24h") {
    return {
      span: "in den letzten 24 Stunden",
      current: "Letzte 24 Std.",
      previous: "24 Std. davor",
      compare: "Im Vergleich zu den 24 Stunden davor",
      per: "pro Stunde, letzte 24 Stunden",
    };
  }
  return {
    span: `in den letzten ${period} Tagen`,
    current: `Letzte ${period} Tage`,
    previous: period === 7 ? "Woche davor" : `${period} Tage davor`,
    compare: `Im Vergleich zu den ${period} Tagen davor`,
    per: `pro Tag, letzte ${period} Tage`,
  };
}

function countryName(code: string) {
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function linkLabel(kind: string, target: string) {
  if (kind === "tel" || kind === "mailto") return target.replace(/^(tel|mailto):/, "");
  try {
    const url = new URL(target);
    return kind === "download" ? decodeURIComponent(url.pathname.split("/").pop() || target) : url.hostname.replace(/^www\./, "");
  } catch {
    return target;
  }
}

/* ---------- Pieces ---------- */

/** Small arrow with the change against the period before; neutral when nothing changed. */
function Trend({ value, title }: { value: number | null; title: string }) {
  if (value === null) return null;
  if (value === 0) return <span className="text-sm text-muted" title={title}>±0 %</span>;
  const up = value > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span title={title} className={cn("inline-flex items-center gap-0.5 text-sm font-medium", up ? "text-success" : "text-danger")}>
      <Icon className="size-4" />
      {Math.abs(value)} %
    </span>
  );
}

function ContactTile({ icon: Icon, label, value }: { icon: typeof Phone; label: string; value: number }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-xl bg-subtle/60 px-2 py-3 text-center">
      <Icon className="size-5 text-muted" strokeWidth={1.75} />
      <span className="text-xl font-semibold tabular-nums">{numberFormat.format(value)}</span>
      <span className="text-sm text-muted">{label}</span>
    </div>
  );
}

function peakSummary(grid: number[][]) {
  let best = { day: 0, hour: 0, views: 0 };
  grid.forEach((hours, day) => hours.forEach((views, hour) => views > best.views && (best = { day, hour, views })));
  if (!best.views) return null;
  return `Am meisten los: ${WEEKDAYS[best.day]} zwischen ${best.hour} und ${best.hour + 1} Uhr.`;
}

/** Weekday × hour grid of page views (German time); stronger tint = more views. */
function PeakHeatmap({ grid }: { grid: number[][] }) {
  const max = Math.max(1, ...grid.flat());
  return (
    <div className="flex flex-col gap-1" role="img" aria-label="Seitenaufrufe nach Wochentag und Uhrzeit">
      {grid.map((hours, day) => (
        <div key={day} className="flex items-center gap-2">
          <span className="w-6 shrink-0 text-xs text-muted">{WEEKDAYS[day].slice(0, 2)}</span>
          <div className="grid h-4 flex-1 grid-cols-24 gap-[2px]">
            {hours.map((views, hour) => (
              <span
                key={hour}
                title={`${WEEKDAYS[day]}, ${hour}–${hour + 1} Uhr: ${numberFormat.format(views)} Aufrufe`}
                className="rounded-[2px] bg-subtle"
                style={views ? { backgroundColor: `color-mix(in oklab, var(--color-accent) ${15 + Math.round((views / max) * 85)}%, transparent)` } : undefined}
              />
            ))}
          </div>
        </div>
      ))}
      <div className="flex gap-2 pt-0.5">
        <span className="w-6 shrink-0" />
        <div className="grid flex-1 grid-cols-4 text-xs text-muted">
          {[0, 6, 12, 18].map((h) => (
            <span key={h}>{h} Uhr</span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** One key fact: what it is, the value, one sentence of context; optionally a small visual below. */
function Highlight({ icon: Icon, label, value, detail, children }: { icon: LucideIcon; label: string; value: string; detail: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-surface px-5 py-4">
      <span className="flex items-center gap-2 text-sm text-muted">
        <Icon className="size-4 shrink-0" strokeWidth={1.75} />
        {label}
      </span>
      <span className="truncate text-lg font-semibold tracking-tight" title={value}>
        {value}
      </span>
      <span className="text-sm text-muted">{detail}</span>
      {children}
    </div>
  );
}

/** Fixed order and tint per device, so a device keeps its look whatever the numbers are. */
const DEVICE_ORDER = [
  { key: "mobile", tint: 100 },
  { key: "desktop", tint: 55 },
  { key: "tablet", tint: 25 },
];

/** Share of visitors per device as one segmented bar with a labelled legend. */
function DeviceSplit({ devices }: { devices: AnalyticsSummary["devices"] }) {
  const parts = DEVICE_ORDER.map((d) => ({ ...d, share: devices.find((x) => x.device === d.key)?.share ?? 0 })).filter((d) => d.share > 0);
  if (parts.length === 0) return null;
  const color = (tint: number) => `color-mix(in oklab, var(--color-accent) ${tint}%, var(--color-surface))`;
  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${deviceLabels[p.key]} ${p.share} %`).join(", ")}>
        {parts.map((p) => (
          <span key={p.key} title={`${deviceLabels[p.key]}: ${p.share} %`} style={{ width: `${p.share}%`, backgroundColor: color(p.tint) }} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
        {parts.map((p) => (
          <span key={p.key} className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ backgroundColor: color(p.tint) }} />
            {deviceLabels[p.key]} <span className="font-medium text-foreground tabular-nums">{p.share} %</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function bucketLabel(key: string) {
  const [date, hour] = key.split("T");
  if (hour !== undefined) return `${Number(hour)}–${Number(hour) + 1} Uhr`;
  return dayLabel.format(new Date(`${date}T00:00:00Z`));
}

/** "Auf einen Blick": the facts a site owner wants first, in plain sentences. */
function Highlights({ a, pageLabel, hourly }: { a: AnalyticsSummary; pageLabel: (path: string) => string; hourly: boolean }) {
  const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
  const topPage = a.pages[0];
  const channelTotal = a.channels.reduce((sum, c) => sum + c.visitors, 0);
  const topChannel = a.channels[0];
  const busiest = a.series.reduce<(typeof a.series)[number] | null>((best, d) => (d.visitors > (best?.visitors ?? 0) ? d : best), null);
  const bounceChange =
    a.bounceRateChange === null || a.bounceRateChange === 0
      ? "der Besuche enden nach einer Seite."
      : `der Besuche enden nach einer Seite (${a.bounceRateChange > 0 ? "+" : "−"}${Math.abs(a.bounceRateChange).toLocaleString("de-DE")} Punkte).`;

  return (
    <section className="mt-5" aria-labelledby="highlights-title">
      <h2 id="highlights-title" className="mb-3 text-base font-semibold">
        Auf einen Blick
      </h2>
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-border bg-border shadow-card sm:grid-cols-2 lg:grid-cols-3">
        <Highlight
          icon={FileText}
          label="Beliebteste Seite"
          value={topPage ? pageLabel(topPage.path) : "–"}
          detail={topPage ? `${share(topPage.views, a.views)} % aller Seitenaufrufe` : "Noch keine Aufrufe."}
        />
        <Highlight
          icon={Signpost}
          label="Wichtigste Quelle"
          value={topChannel?.channel ?? "–"}
          detail={topChannel ? `${share(topChannel.visitors, channelTotal)} % der Besucher kommen so auf die Website.` : "Noch keine Besucher."}
        />
        <Highlight
          icon={Clock}
          label={hourly ? "Stärkste Stunde" : "Stärkster Tag"}
          value={busiest ? bucketLabel(busiest.day) : "–"}
          detail={busiest ? `${numberFormat.format(busiest.visitors)} Besucher in dieser Zeit.` : "Noch keine Besucher."}
        />
        <Highlight icon={LogOut} label="Absprungrate" value={`${a.bounceRate.toLocaleString("de-DE")} %`} detail={bounceChange} />
        <Highlight
          icon={Layers}
          label="Seiten pro Besuch"
          value={a.viewsPerVisit.toLocaleString("de-DE")}
          detail={a.viewsPerVisit >= 2 ? "Besucher sehen sich mehrere Seiten an." : "Die meisten sehen sich nur eine Seite an."}
        />
        <Highlight icon={MonitorSmartphone} label="Geräte" value={deviceLabels[[...a.devices].sort((x, y) => y.visitors - x.visitors)[0]?.device] ?? "–"} detail="Damit kommen die meisten Besucher.">
          <DeviceSplit devices={a.devices} />
        </Highlight>
      </div>
    </section>
  );
}

/* ---------- Page ---------- */

export function AnalyticsView({
  a,
  period,
  enabled,
  canManage,
  siteKey,
  titles,
  google,
}: {
  a: AnalyticsSummary;
  period: Period;
  enabled: boolean;
  canManage: boolean;
  siteKey: string;
  /** Page path → page title, so customers see "Kontakt" instead of "/kontakt". */
  titles: Map<string, string>;
  /** Google cards (PageSpeed, Maps position); they stream in on their own. */
  google?: React.ReactNode;
}) {
  const pageLabel = (path: string) => titles.get(path) ?? path;
  const t = periodTexts(period);
  const empty = a.views === 0;
  const peak = peakSummary(a.peaks);
  const otherClicks = a.events.filter((e) => e.kind === "download" || e.kind === "outbound");

  return (
    <PageContainer>
      <PageHeader
        title="Statistiken"
        description="Wie viele Menschen deine Website besuchen und was sie dort tun."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {a.live > 0 && (
              <span className="flex items-center gap-2 text-sm text-muted" title="Besucher der letzten 5 Minuten">
                <span className="relative flex size-2.5">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-success" />
                </span>
                {a.live === 1 ? "1 Besucher gerade online" : `${numberFormat.format(a.live)} Besucher gerade online`}
              </span>
            )}
            <RangeControl period={period} />
          </div>
        }
      />

      {!enabled && (
        <Card className="mb-5 flex flex-wrap items-center gap-4 border-warning/40 px-5 py-4">
          <span className="min-w-0 flex-1 text-[15px]">Die Statistik ist ausgeschaltet. Neue Besuche werden nicht gezählt.</span>
          {canManage && (
            <Link href="/settings" className={buttonStyles({ variant: "secondary", size: "sm" })}>
              Einschalten
            </Link>
          )}
        </Card>
      )}

      {empty ? (
        <Card className="flex flex-col items-center gap-3 px-6 py-14 text-center">
          <span className="flex size-12 items-center justify-center rounded-xl bg-subtle text-muted">
            <ChartLine className="size-6" strokeWidth={1.75} />
          </span>
          <h2 className="text-lg font-semibold">Noch keine Besuche {t.span}</h2>
          <p className="max-w-md text-[15px] text-muted">
            Sobald jemand deine Website öffnet, erscheinen hier die Zahlen. Das dauert nach dem Veröffentlichen meist nur wenige
            Minuten.
          </p>
          <p className="max-w-md text-sm text-muted">
            Für Entwickler: Die Website meldet Aufrufe an{" "}
            <code className="font-mono text-xs break-all">POST /api/public/{siteKey}/collect</code>.
          </p>
        </Card>
      ) : (
        <>
          {/* Overview: the four numbers that matter; the picked one drives the chart */}
          <OverviewCard
            metrics={[
              {
                key: "visitors",
                label: "Besucher",
                value: numberFormat.format(a.visitors),
                note: <Trend value={a.visitorsChange} title={t.compare} />,
                help: "Verschiedene Personen, die deine Website geöffnet haben",
                data: a.series.map((d) => ({ date: d.day, value: d.visitors, previous: d.previous.visitors })),
                unit: "Besucher",
                chartLabel: `Besucher ${t.per}`,
              },
              {
                key: "views",
                label: "Seitenaufrufe",
                value: numberFormat.format(a.views),
                note: <Trend value={a.viewsChange} title={t.compare} />,
                help: "Wie oft Seiten insgesamt geöffnet wurden",
                data: a.series.map((d) => ({ date: d.day, value: d.views, previous: d.previous.views })),
                unit: "Aufrufe",
                chartLabel: `Seitenaufrufe ${t.per}`,
              },
              {
                key: "duration",
                label: "Verweildauer",
                value: formatDuration(a.avgDuration),
                note: <Trend value={a.durationChange} title={t.compare} />,
                help: "So lange bleibt ein Besuch im Durchschnitt auf der Website",
                data: a.series.map((d) => ({ date: d.day, value: d.duration, previous: d.previous.duration })),
                format: "duration",
                chartLabel: `Durchschnittliche Verweildauer ${t.per}`,
              },
              {
                key: "contacts",
                label: "Anfragen",
                value: numberFormat.format(a.contacts),
                note: (
                  <>
                    <Trend value={a.contactsChange} title={t.compare} />
                    {a.visits > 0 && <span className="text-sm text-muted">{a.contactRate.toLocaleString("de-DE")} % der Besuche</span>}
                  </>
                ),
                help: "Besuche, bei denen jemand ein Formular geschickt, angerufen oder eine E-Mail geschrieben hat",
                data: a.series.map((d) => ({ date: d.day, value: d.contacts, previous: d.previous.contacts })),
                unit: "Anfragen",
                chartLabel: `Anfragen ${t.per}`,
              },
            ]}
            currentLabel={t.current}
            previousLabel={t.previous}
          />

          <Highlights a={a} pageLabel={pageLabel} hourly={a.hourly} />

          <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
            <BreakdownCard
              title="Was wird angesehen?"
              tabs={[{ key: "pages", label: "Seiten", valueLabel: "Aufrufe", items: a.pages.map((p) => ({ label: pageLabel(p.path), value: p.views })) }]}
            />
            <BreakdownCard
              title="Woher kommen die Besucher?"
              tabs={[
                { key: "channels", label: "Überblick", valueLabel: "Besucher", items: a.channels.map((c) => ({ label: c.channel, value: c.visitors })) },
                {
                  key: "sites",
                  label: "Websites",
                  valueLabel: "Besucher",
                  items: a.referrers.filter((r) => r.source !== "Direkt").map((r) => ({ label: r.source, value: r.visitors })),
                },
                {
                  key: "campaigns",
                  label: "Kampagnen",
                  valueLabel: "Besucher",
                  items: a.campaigns.map((c) => ({ label: c.campaign ?? c.source ?? "", hint: c.campaign ? (c.source ?? undefined) : undefined, value: c.visitors })),
                },
              ]}
            />

            {/* Contacts */}
            <Card className="flex flex-col gap-4 px-5 py-4">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-base font-semibold">Wer hat Kontakt aufgenommen?</h2>
                <p className="text-sm text-muted">
                  {a.contacts === 0
                    ? "Noch keine Anfragen im Zeitraum."
                    : a.contactChannels[0]
                      ? `Die meisten Anfragen kamen über: ${a.contactChannels[0].channel}.`
                      : `${numberFormat.format(a.contacts)} Besuche mit Anfrage.`}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <ContactTile icon={FileText} label="Formulare" value={a.forms} />
                <ContactTile icon={Phone} label="Anrufe" value={a.eventTotals.tel} />
                <ContactTile icon={Mail} label="E-Mails" value={a.eventTotals.mailto} />
              </div>
              {otherClicks.length > 0 && (
                <div className="flex flex-col gap-1.5 border-t border-border pt-3">
                  <span className="text-sm font-medium">Außerdem angeklickt</span>
                  <ul className="flex flex-col gap-1 text-[15px]">
                    {otherClicks.slice(0, 4).map((e) => (
                      <li key={e.kind + e.target} className="flex items-center justify-between gap-4">
                        <span className="min-w-0 truncate">
                          {linkLabel(e.kind, e.target)}{" "}
                          <span className="text-sm text-muted">{e.kind === "download" ? "Download" : "Link"}</span>
                        </span>
                        <span className="shrink-0 tabular-nums">{numberFormat.format(e.clicks)}×</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>

            <BreakdownCard
              title="Wer sind die Besucher?"
              tabs={[
                {
                  key: "devices",
                  label: "Geräte",
                  valueLabel: "Besucher",
                  items: [...a.devices]
                    .sort((x, y) => y.visitors - x.visitors)
                    .map((d) => ({ label: deviceLabels[d.device] ?? d.device, hint: `${d.share} %`, value: d.visitors })),
                },
                { key: "countries", label: "Länder", valueLabel: "Besucher", items: a.countries.map((c) => ({ label: countryName(c.country), value: c.visitors })) },
                { key: "browsers", label: "Browser", valueLabel: "Besucher", items: a.browsers.map((b) => ({ label: b.browser, value: b.visitors })) },
              ]}
            />

            {/* Peak times */}
            <Card className={cn("flex flex-col gap-4 px-5 py-4", !a.personal && "lg:col-span-2")}>
              <div className="flex flex-col gap-0.5">
                <h2 className="text-base font-semibold">Wann ist am meisten los?</h2>
                <p className="text-sm text-muted">{peak ?? "Noch zu wenig Daten."}</p>
              </div>
              <PeakHeatmap grid={a.peaks} />
            </Card>

            {a.personal && (
              <Card className="flex flex-col py-4">
                <div className="flex flex-col gap-0.5 px-5 pb-3">
                  <h2 className="text-base font-semibold">Letzte Besuche</h2>
                  <p className="text-sm text-muted">
                    {a.returning > 0 ? `${numberFormat.format(a.returning)} Besucher kamen im Zeitraum wieder.` : "Die neuesten Besuche im Zeitraum."}
                  </p>
                </div>
                <ul className="flex flex-col">
                  {a.recent.slice(0, 6).map((v) => (
                    <li key={v.session} className="flex items-center justify-between gap-4 border-t border-border px-5 py-2.5 text-[15px]">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">
                          {pageLabel(v.entry)}
                          {v.pages > 1 && <span className="text-muted"> + {v.pages - 1} weitere</span>}
                        </span>
                        <span className="truncate text-sm text-muted">
                          {[`Besucher ${v.visitor}`, v.country && countryName(v.country), deviceLabels[v.device] ?? v.device, v.referrer ?? "Direkt"].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end text-sm text-muted">
                        <span>{dateTime.format(new Date(v.start))}</span>
                        <span>{v.returning ? "Wiederkehrend" : "Neu"}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </>
      )}

      {google}

      {/* Privacy, one line */}
      <p className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
        {a.personal ? <UserSearch className="size-4" /> : <ShieldCheck className="size-4 text-success" />}
        {a.personal
          ? "Ohne Cookies und ohne gespeicherte IP-Adressen. Personenbezogene Statistik ist an: wiederkehrende Besucher werden erkannt."
          : "Ohne Cookies und ohne gespeicherte IP-Adressen, kein Cookie-Banner nötig."}
        {canManage && (
          <Link href="/settings" className="font-medium text-foreground underline-offset-4 hover:underline">
            Einstellungen
          </Link>
        )}
      </p>
    </PageContainer>
  );
}
