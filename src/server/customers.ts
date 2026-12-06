export const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export type CustomerInput = { name: string; contactName: string; contactEmail: string; phone: string; notes: string; status?: "active" | "paused" | "archived" };

/** Trims and checks a customer record. Shared by the admin actions and the integration API. */
export function cleanCustomer(input: CustomerInput) {
  const name = input.name.trim();
  if (!name) throw new Error("Der Kunde braucht einen Namen.");
  const contactEmail = input.contactEmail.trim().toLowerCase();
  if (contactEmail && !validEmail(contactEmail)) throw new Error("Bitte gib eine gültige E-Mail-Adresse ein.");
  return {
    name,
    contactName: input.contactName.trim(),
    contactEmail,
    phone: input.phone.trim(),
    notes: input.notes.trim(),
    ...(input.status ? { status: input.status } : {}),
  };
}
