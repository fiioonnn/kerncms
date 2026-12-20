import { redirect } from "next/navigation";

export default async function GlobalsPage({ searchParams }: PageProps<"/globals">) {
  const params = await searchParams;
  const query = new URLSearchParams({ tab: "globals" });
  for (const key of ["key"]) {
    const value = params[key];
    if (typeof value === "string") query.set(key, value);
  }
  redirect(`/website?${query}`);
}
