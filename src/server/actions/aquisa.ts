"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { publicBaseUrl } from "@/lib/public-url";
import { run } from "../action";
import { requireAdmin } from "../auth";
import { AquisaError, CALLBACK_PATH, PENDING_COOKIE, PENDING_MAX_AGE, beginConnect, disconnectAquisa, listAquisaCustomers, normalizeAquisaUrl, type AquisaCustomer } from "../aquisa";

/** Starts connecting to Aquisa: gives the address of Aquisa's approval page (only an Aquisa admin can approve there). */
export async function connectAquisa(address: string) {
  return run(async () => {
    await requireAdmin();
    const url = normalizeAquisaUrl(address);
    if (!url) throw new Error("Gib die Adresse von Aquisa an, etwa https://aquisa.example.com (http nur für localhost).");
    const origin = publicBaseUrl(new Request("http://localhost/", { headers: await headers() }));
    const { authorizeUrl, pending } = await beginConnect(url, origin);
    (await cookies()).set(PENDING_COOKIE, JSON.stringify(pending), {
      httpOnly: true,
      sameSite: "lax",
      secure: origin.startsWith("https://"),
      // Only the callback needs it.
      path: CALLBACK_PATH,
      maxAge: PENDING_MAX_AGE,
    });
    return { url: authorizeUrl };
  });
}

/** Forgets the connection here. (In Aquisa it can be ended under Einstellungen › KI-Zugang.) */
export async function disconnectAquisaAction() {
  return run(async () => {
    await requireAdmin();
    await disconnectAquisa();
    revalidatePath("/admin/aquisa");
    return null;
  });
}

export type AquisaList = { connected: false } | { connected: true; customers: AquisaCustomer[] };

/** Aquisa's customers for the "Neuer Kunde" dialog; `connected: false` when there's nothing to offer. */
export async function searchAquisaCustomers(q: string) {
  return run(async (): Promise<AquisaList> => {
    await requireAdmin();
    try {
      return { connected: true, customers: await listAquisaCustomers(q) };
    } catch (error) {
      if (error instanceof AquisaError && error.code === "notconnected") return { connected: false };
      throw error;
    }
  });
}
