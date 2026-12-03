import type { Period } from "@/server/analytics";
import { getAnalytics, getPages, getSettings } from "@/server/queries";
import { AnalyticsView } from "./analytics-view";
import { GoogleCards } from "./google-cards";

export const metadata = { title: "Statistiken" };

const RANGES = [7, 30, 90];

function periodOf(value: unknown): Period {
  if (value === "today" || value === "24h") return value;
  const days = Number(value);
  return RANGES.includes(days) ? days : 30;
}

export default async function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  const period = periodOf((await searchParams).days);
  const [a, settings, pages] = await Promise.all([getAnalytics(period), getSettings(), getPages()]);
  return (
    <AnalyticsView
      a={a}
      period={period}
      enabled={settings.site.analyticsEnabled}
      canManage={settings.role === "admin" || settings.role === "owner"}
      siteKey={settings.site.key}
      titles={new Map(pages.map((p) => [p.path, p.title]))}
      google={<GoogleCards />}
    />
  );
}
