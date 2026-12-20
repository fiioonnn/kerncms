import { redirect } from "next/navigation";

/** Keep bookmarked date ranges working on the consolidated dashboard. */
export default async function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  const { days } = await searchParams;
  redirect(typeof days === "string" ? `/?days=${encodeURIComponent(days)}` : "/");
}
