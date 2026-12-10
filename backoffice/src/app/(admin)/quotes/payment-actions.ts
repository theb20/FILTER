"use server";

import { revalidatePath } from "next/cache";
import { adminAct, errorMessage } from "@/lib/admin";
import type { FormState } from "@/components/ui/client";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (requestId: string, ok: string): FormState => { revalidatePath(`/quotes/${requestId}`); return { ok }; };

/** Virement déclaré par le client : l'équipe constate la réception sur le relevé, à une date qui ne peut pas être future. */
export async function confirmQuotePayment(id: string, requestId: string, _: FormState, form: FormData): Promise<FormState> {
  const receivedOn = text(form, "receivedOn");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)) return { error: "Indiquez la date de réception du virement." };
  const note = text(form, "note");
  const r = await adminAct("POST", `/admin/finance/quote-payments/${id}/confirm`, { body: { receivedOn, note: note || undefined } });
  if (!r.ok) return { error: errorMessage(r) };
  return done(requestId, "Virement confirmé : le client est prévenu par e-mail.");
}

/** Virement introuvable sur le relevé : le paiement est refusé, le client peut recommencer. */
export async function rejectQuotePayment(id: string, requestId: string, _: FormState, form: FormData): Promise<FormState> {
  const reason = text(form, "reason");
  if (reason.length < 3) return { error: "Indiquez la raison du refus (3 caractères au moins)." };
  const r = await adminAct("POST", `/admin/finance/quote-payments/${id}/reject`, { body: { reason } });
  if (!r.ok) return { error: errorMessage(r) };
  return done(requestId, "Paiement refusé.");
}

/** Relit l'état du paiement chez l'agrégateur (utile si la notification n'est pas arrivée). */
export async function checkQuotePayment(id: string, requestId: string): Promise<FormState> {
  const r = await adminAct<{ status: string }>("POST", `/admin/finance/quote-payments/${id}/check`);
  if (!r.ok) return { error: errorMessage(r) };
  return done(requestId, "État relu auprès de l'agrégateur.");
}

/** Crée (ou recrée après une panne) l'opération de revenu et son écriture en brouillon. Sans effet si elle existe déjà. */
export async function recordQuotePaymentAccounting(id: string, requestId: string): Promise<FormState> {
  const r = await adminAct("POST", `/admin/finance/quote-payments/${id}/accounting`);
  if (!r.ok) return { error: errorMessage(r) };
  return done(requestId, "Paiement inscrit en comptabilité (écriture en brouillon, à valider).");
}
