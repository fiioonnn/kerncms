import Link from "next/link";
import { formatDateTime } from "@/components/collections/format";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { ExternalLink, Loader2 } from "lucide-react";
import {
  PageSpeedView,
  Rating,
  rankBadge,
} from "@/components/seo/google-views";
import { Card } from "@/components/ui/display";
import { db } from "@/db";
import { seoKeywords } from "@/db/schema";
import { cn } from "@/lib/utils";
import { getPages } from "@/server/queries";
import {
  googleOverview,
  liveUrlOf,
  mapsBusiness,
  mapsEnabled,
  mapsRank,
  pageSpeed,
  pageSpeedEnabled,
  searchRank,
  serperEnabled,
} from "@/server/seo/google";
import { getWorkspace } from "@/server/sites";

/*
 * Google on the statistics page: PageSpeed of the home page and the search and Maps position for
 * the focus keywords set in the editor. Each card streams in on its own; PageSpeed alone takes 10–30 seconds.
 */

const MAX_KEYWORDS = 10;

type Phrase = { phrase: string; pages: string[]; note?: string };

function Head({ title, note }: { title: string; note: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-sm text-muted">{note}</p>
    </div>
  );
}

function Pending({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-4 px-5 py-4">
      <Head title={title} note={note} />
      <p className="flex items-center gap-2 text-sm text-muted">
        <Loader2 className="size-4 animate-spin" />
        {children}
      </p>
    </Card>
  );
}

const SPEED = {
  title: "Wie schnell ist die Website?",
  note: "Startseite auf dem Smartphone, gemessen von Google PageSpeed.",
};
const FOUND = {
  title: "Wo steht die Firma bei Google?",
  note: "Platz in der Google-Suche und bei Google Maps für den Firmennamen, die Branche und die Fokus-Suchphrasen der Seiten.",
};

async function SpeedCard({ url }: { url: string }) {
  const result = await pageSpeed(url).then(
    (data) => ({ data, error: null }),
    (error: Error) => ({ data: null, error: error.message }),
  );
  return (
    <Card className="flex flex-col gap-4 px-5 py-4">
      <Head {...SPEED} />
      {result.data ? (
        <PageSpeedView data={result.data} />
      ) : (
        <p className="text-sm text-danger">{result.error}</p>
      )}
    </Card>
  );
}

async function FoundCard({
  siteId,
  siteName,
  liveUrl,
}: {
  siteId: string;
  siteName: string;
  liveUrl: string;
}) {
  const [pages, keywords] = await Promise.all([
    getPages(),
    db
      .select({ page: seoKeywords.page, keyword: seoKeywords.keyword })
      .from(seoKeywords)
      .where(eq(seoKeywords.siteId, siteId)),
  ]);
  const titles = new Map(pages.map((p) => [p.name, p.title]));
  // One search per phrase, even when several pages share it; pages that no longer exist drop out.
  const phrases = new Map<string, Phrase>();
  for (const k of keywords) {
    const title = titles.get(k.page);
    if (!title) continue;
    const key = k.keyword.toLowerCase();
    const entry = phrases.get(key) ?? { phrase: k.keyword, pages: [] };
    entry.pages.push(title);
    phrases.set(key, entry);
  }
  const focus = [...phrases.values()].slice(0, MAX_KEYWORDS);

  const maps = mapsEnabled();
  const serper = serperEnabled();
  const rank = (phrase: string) =>
    Promise.allSettled([
      serper ? searchRank(phrase, liveUrl) : null,
      maps ? mapsRank(phrase, liveUrl) : null,
    ]);

  // Checked without any setup, like a customer would search: the company name and, once Google
  // knows the business, its category and town ("Trockenbauunternehmen Hamburg").
  const business = maps
    ? mapsBusiness(siteName, liveUrl).then(
        (place) => ({ place, error: null }),
        (e: Error) => ({ place: null, error: e.message }),
      )
    : Promise.resolve(null);
  const automatic = business.then((b) => {
    const list: Phrase[] = [
      { phrase: siteName, pages: [], note: "Firmenname" },
    ];
    const place = b?.place;
    if (place?.category && place.city) {
      list.push({
        phrase: `${place.category} ${place.city}`,
        pages: [],
        note: "Branche und Ort laut Google-Profil",
      });
    }
    return list.filter((p) => !phrases.has(p.phrase.toLowerCase()));
  });

  const [resolved, rows] = await Promise.all([
    business,
    Promise.all([
      automatic.then((list) =>
        Promise.all(
          list.map(async (p) => ({ ...p, ranks: await rank(p.phrase) })),
        ),
      ),
      Promise.all(
        focus.map(async (p) => ({ ...p, ranks: await rank(p.phrase) })),
      ),
    ]).then(([a, f]) => [...a, ...f]),
  ]);
  const place = resolved?.place ?? null;

  return (
    <Card className="flex flex-col gap-4 px-5 py-4">
      <Head {...FOUND} />
      {resolved?.error && (
        <p className="text-sm text-danger">{resolved.error}</p>
      )}
      {place && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-subtle/60 px-4 py-3">
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-[15px] font-medium">
              {place.name}
            </span>
            <Rating place={place} />
          </span>
          {place.mapsUrl && (
            <a
              href={place.mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-sm font-medium hover:text-accent"
            >
              Auf Google Maps
              <ExternalLink className="size-3.5" />
            </a>
          )}
        </div>
      )}
      {resolved && !resolved.error && !place && (
        <p className="text-sm text-muted">
          Kein Google-Unternehmensprofil gefunden, das auf diese Website
          verlinkt. Ohne Profil mit eingetragener Website erscheint die Firma
          nicht bei Google Maps.
        </p>
      )}

      <div className="flex flex-col">
        <div className="flex items-center gap-2 pb-1.5 text-xs font-medium text-muted">
          <span className="min-w-0 flex-1">Suchphrase</span>
          {serper && <span className="w-20 text-center">Suche</span>}
          {maps && <span className="w-20 text-center">Maps</span>}
        </div>
        <ul className="flex flex-col">
          {rows.map((p) => (
            <li
              key={p.phrase}
              className="flex items-center gap-2 border-t border-border py-2.5 text-[15px]"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">„{p.phrase}“</span>
                <span className="truncate text-sm text-muted">
                  {p.note ?? p.pages.join(", ")}
                </span>
              </span>
              {serper && <RankBadge result={p.ranks[0]} />}
              {maps && <RankBadge result={p.ranks[1]} />}
            </li>
          ))}
        </ul>
      </div>

      {focus.length === 0 && (
        <p className="text-sm text-muted">
          Weitere Suchphrasen kommen dazu, sobald im Editor im Tab „SEO“
          Fokus-Suchphrasen für die wichtigsten Seiten festgelegt sind, z. B.
          „Friseur Kreuzberg“.
        </p>
      )}
    </Card>
  );
}

function RankBadge({
  result,
}: {
  result: PromiseSettledResult<{
    position: number | null;
    checked: number;
  } | null>;
}) {
  if (result.status === "rejected") {
    return (
      <span
        className="w-20 shrink-0 text-center text-sm text-danger"
        title={(result.reason as Error).message}
      >
        Fehler
      </span>
    );
  }
  const position = result.value?.position ?? null;
  return (
    <span className="flex w-20 shrink-0 justify-center">
      <span
        className={cn(
          "rounded-full px-2.5 text-sm leading-6 font-medium whitespace-nowrap tabular-nums",
          rankBadge(position),
        )}
      >
        {position === null
          ? `> ${result.value?.checked || 20}`
          : `Platz ${position}`}
      </span>
    </span>
  );
}

/** Shown in place of a card whose service has no key on the server. */
function NotSetUp({
  title,
  note,
  envNames,
  admin,
}: {
  title: string;
  note: string;
  envNames: string[];
  admin: boolean;
}) {
  return (
    <Card className="flex flex-col gap-3 px-5 py-4">
      <Head title={title} note={note} />
      <p className="text-sm text-muted">
        {admin ? (
          <>
            Noch nicht eingerichtet. Dafür auf dem Server{" "}
            {envNames.map((name, i) => (
              <span key={name}>
                {i > 0 && (i === envNames.length - 1 ? " und " : ", ")}
                <code className="font-mono text-xs">{name}</code>
              </span>
            ))}{" "}
            setzen.
          </>
        ) : (
          "Noch nicht eingerichtet. Ein Admin kann das freischalten."
        )}
      </p>
    </Card>
  );
}

/** The SEO section: Google position and PageSpeed, or what is missing to show them. */
export async function GoogleCards() {
  const speed = pageSpeedEnabled();
  const found = mapsEnabled() || serperEnabled();
  const ws = await getWorkspace("analytics.read");
  const liveUrl = ws.site.liveUrl;
  const admin = ws.user.isAdmin;

  return (
    <section id="google" className="mt-8 flex scroll-mt-24 flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-lg font-semibold tracking-tight">SEO</h2>
        <p className="text-[15px] text-muted">
          Wie die Website bei Google gefunden wird und wie schnell sie lädt.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {!liveUrl ? (
          <Card className="flex flex-col gap-2 px-5 py-4 lg:col-span-2">
            <Head
              title="Google"
              note="Für diese Website ist keine Live-Adresse hinterlegt. Ohne sie lassen sich Ladezeit und Position bei Google nicht ermitteln."
            />
          </Card>
        ) : (
          <>
            {found ? (
              <Suspense
                fallback={<Pending {...FOUND}>Suche bei Google…</Pending>}
              >
                <FoundCard
                  siteId={ws.site.id}
                  siteName={ws.site.name}
                  liveUrl={liveUrl}
                />
              </Suspense>
            ) : (
              <NotSetUp
                {...FOUND}
                envNames={["SERPER_API_KEY", "GOOGLE_MAPS_API_KEY"]}
                admin={admin}
              />
            )}
            {speed ? (
              <Suspense
                fallback={
                  <Pending {...SPEED}>
                    Google misst die Startseite. Das dauert bis zu 30 Sekunden…
                  </Pending>
                }
              >
                <SpeedCard url={liveUrlOf(liveUrl, "/")} />
              </Suspense>
            ) : (
              <NotSetUp
                {...SPEED}
                envNames={["PAGESPEED_API_KEY"]}
                admin={admin}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}

function Score({ label, score }: { label: string; score: number | null }) {
  const color = score === null ? "text-muted" : score >= 90 ? "text-success" : score >= 50 ? "text-warning" : "text-danger";
  return (
    <div className="flex flex-col items-center gap-1">
      <div className={cn("relative grid size-14 place-items-center text-lg font-semibold tabular-nums", color)}>
        <svg aria-hidden className="absolute inset-0 size-full -rotate-90" viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth="4">
          <circle cx="28" cy="28" r="25" opacity=".14" />
          <circle cx="28" cy="28" r="25" pathLength="100" strokeDasharray={`${score ?? 0} 100`} strokeLinecap="round" />
        </svg>
        {score ?? "–"}
      </div>
      <span className="text-center text-xs text-muted">{label}</span>
    </div>
  );
}

export async function GoogleSummary({ refresh, days }: { refresh: boolean; days: string | number }) {
  const { site } = await getWorkspace("analytics.read");
  const { speed, rank } = site.liveUrl ? await googleOverview(site.liveUrl, site.name, refresh) : { speed: null, rank: null };
  const scores = speed?.value.scores;
  return (
    <Card className="@container flex flex-col gap-4 p-5">
      <h2 className="text-lg font-semibold tracking-tight">Google und Ladezeiten</h2>
      {scores && (
        <div>
          <div className="grid grid-cols-2 gap-y-3 @sm:grid-cols-4">
            <Score label="Performance" score={scores.performance} />
            <Score label="Barrierefreiheit" score={scores.accessibility} />
            <Score label="Best Practices" score={scores.bestPractices} />
            <Score label="SEO" score={scores.seo} />
          </div>
          <p className="mt-3 text-center text-xs text-muted">Mobil · {formatDateTime(speed.value.fetchedAt)}</p>
        </div>
      )}
      {rank && (
        <div className="flex items-center gap-3 border-t border-border pt-3">
          <span className="grid size-14 shrink-0 place-items-center rounded-full border-4 border-accent/20 text-lg font-semibold text-accent">
            {rank.value.position ? `#${rank.value.position}` : "–"}
          </span>
          <div className="min-w-0 text-sm">
            <p className="font-medium [overflow-wrap:anywhere]">{rank.value.query}</p>
            <p className="text-xs text-muted">{rank.value.position ? "Google-Suche" : `Kein Treffer unter ${rank.value.checked} Ergebnissen`} · {formatDateTime(new Date(rank.at).toISOString())}</p>
          </div>
        </div>
      )}
      {!scores && !rank && <p className="text-sm text-muted">{site.liveUrl ? "Noch keine Messung gespeichert." : "Keine Live-Adresse hinterlegt."}</p>}
      {(speed?.failed || rank?.failed) && <p className="text-sm text-warning">Aktualisierung fehlgeschlagen. Letzter Messstand wird angezeigt.</p>}
      {site.liveUrl && <Link prefetch={false} scroll={false} href={`/?days=${days}&google=1#google`} className="text-sm font-medium text-accent hover:underline">
        {refresh ? "Details ansehen" : "Google-Daten laden"}
      </Link>}
    </Card>
  );
}
