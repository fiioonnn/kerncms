import type { FormDef } from "@/lib/kern-types";

// Optional local inbox fixtures. Never register these as public forms or mail destinations.
export function inboxForms(siteId: string, forms: FormDef[]): FormDef[] {
  if (process.env.NODE_ENV !== "development" || siteId !== process.env.KERN_DEMO_FORMS_SITE) return forms;
  const demos = [
    { key: "demo-angebot", label: "Angebotsanfrage (Test)" },
    { key: "demo-beratung", label: "Beratung (Test)" },
  ];
  return [...forms, ...demos.filter(demo => !forms.some(form => form.key === demo.key)).map((demo): FormDef => ({
    ...demo,
    fields: [
      { name: "name", label: "Name", type: "text" },
      { name: "email", label: "E-Mail", type: "email" },
      { name: "betreff", label: "Betreff", type: "text" },
      { name: "message", label: "Nachricht", type: "textarea" },
    ],
  }))];
}
