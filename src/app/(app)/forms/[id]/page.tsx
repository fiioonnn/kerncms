import { notFound } from "next/navigation";
import { getForms } from "@/server/queries";
import { getSiteContext } from "@/server/sites";
import { MessageDetail } from "../forms-inbox";

export const metadata = { title: "Nachricht" };

export default async function MessagePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) notFound();
  if (!(await getSiteContext()).permissions.includes("forms.read")) notFound();
  const { forms, submissions, settings } = await getForms(id);
  const message = submissions[0];
  if (!message) notFound();
  const { form, tab } = await searchParams;
  const filters = new URLSearchParams();
  if (typeof form === "string" && forms.some(f => f.key === form)) filters.set("form", form);
  const folder = tab ?? (message.spam ? "spam" : message.archived ? "archive" : "inbox");
  if (folder === "archive" || folder === "spam") filters.set("tab", folder);
  return <MessageDetail key={id} initial={message} form={forms.find(f => f.key === message.form)}
    settings={settings[message.form]} back={`/forms${filters.size ? "?" + filters : ""}`} />;
}
