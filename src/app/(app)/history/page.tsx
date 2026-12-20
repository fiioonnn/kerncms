import { redirect } from "next/navigation";

export default async function HistoryPage({ searchParams }: PageProps<"/history">) {
  const params = await searchParams;
  const query = new URLSearchParams({ tab: "history" });
  for (const key of ["file", "limit"]) {
    const value = params[key];
    if (typeof value === "string") query.set(key, value);
  }
  redirect(`/website?${query}`);
}
