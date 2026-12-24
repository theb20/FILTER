"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { adminAct, errorMessage } from "@/lib/admin";
import type { FormState } from "@/components/ui/client";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Virement ou paiement à la livraison constaté par l'équipe : la commande passe « payée » et le client est prévenu. */
export async function markPaid(orderId: string, paymentId: string, currency: string, _: FormState, form: FormData): Promise<FormState> {
  const amount = text(form, "amount").replace(/[\s  ]/g, "");
  if (!/^\d+$/.test(amount) || amount === "0") return { error: "Indiquez le montant reçu (nombre entier)." };
  const day = text(form, "receivedOn");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Indiquez la date de réception." };
  const reference = text(form, "bankReference");
  const r = await adminAct("POST", `/admin/payments/${paymentId}/mark-paid`, {
    headers: { "Idempotency-Key": randomUUID() },
    body: { receivedAmount: { amount, currency }, receivedAt: `${day}T12:00:00Z`, bankReference: reference || null, note: text(form, "note") || null },
  });
  if (!r.ok) return { error: errorMessage(r) };
  revalidatePath(`/orders/${orderId}`);
  return { ok: "Paiement enregistré : la commande est payée (la mise à jour peut prendre quelques secondes)." };
}

/** Fait avancer la commande (préparation, expédition, livraison) ou l'annule avec un motif. */
export async function transition(orderId: string, to: string, _: FormState, form: FormData): Promise<FormState> {
  const reason = text(form, "reason");
  const note = text(form, "note");
  if (to === "cancelled" && !reason) return { error: "Choisissez le motif d'annulation." };
  const r = await adminAct("POST", `/admin/orders/${orderId}/transitions`, { body: { to, reason: reason || null, note: note || null } });
  if (!r.ok) return { error: errorMessage(r) };
  revalidatePath(`/orders/${orderId}`);
  return { ok: "Commande mise à jour : le client est prévenu par e-mail." };
}

export async function addNote(orderId: string, _: FormState, form: FormData): Promise<FormState> {
  const t = text(form, "text");
  if (!t) return { error: "La note est vide." };
  const r = await adminAct("POST", `/admin/orders/${orderId}/notes`, { body: { text: t } });
  if (!r.ok) return { error: errorMessage(r) };
  revalidatePath(`/orders/${orderId}`);
  return { ok: "Note ajoutée." };
}

/** Moyens de paiement proposés aux clients et délais de paiement. */
export async function savePaymentSettings(_: FormState, form: FormData): Promise<FormState> {
  const kinds = ["mobile_money", "bank_transfer", "cash_on_delivery"].filter((k) => form.get(k) === "on");
  const int = (k: string) => { const v = text(form, k); return v === "" ? null : Number.parseInt(v, 10); };
  const mm = int("mobileMoneyMinutes"), days = int("bankTransferBusinessDays"), max = text(form, "codMax").replace(/[\s  ]/g, "");
  if ((mm !== null && !(mm > 0)) || (days !== null && !(days > 0))) return { error: "Les délais doivent être des nombres entiers positifs." };
  if (max !== "" && !/^\d+$/.test(max)) return { error: "Le plafond du paiement à la livraison doit être un nombre entier." };
  const zones = text(form, "codZones").split(",").map((z) => z.trim()).filter(Boolean);
  const r = await adminAct("PUT", "/admin/payment-settings", {
    body: {
      enabledMethodKinds: kinds,
      windows: { mobileMoneyMinutes: mm, cardMinutes: null, bankTransferBusinessDays: days },
      cashOnDelivery: { maxAmount: max ? { amount: max, currency: "XOF" } : null, eligibleZoneCodes: zones.length ? zones : null },
    },
  });
  if (!r.ok) return { error: errorMessage(r) };
  revalidatePath("/orders");
  return { ok: "Réglages des paiements enregistrés." };
}
