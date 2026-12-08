"use server";

import { revalidatePath } from "next/cache";
import { adminAct, errorMessage } from "@/lib/admin";
import type { FormState } from "@/components/ui/client";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const idOrNull = (f: FormData, k: string) => text(f, k) || null;

/** Réglages « Paiement des devis » : coordonnées bancaires montrées au client, Mobile Money, imputation comptable. */
export async function putPaymentSettings(_: FormState, form: FormData): Promise<FormState> {
  const r = await adminAct("PUT", "/admin/finance/payment-settings", {
    body: {
      mobileMoneyEnabled: form.get("mobileMoneyEnabled") === "on",
      bankName: text(form, "bankName"), accountHolder: text(form, "accountHolder"), iban: text(form, "iban").replace(/\s+/g, "").toUpperCase(),
      bic: text(form, "bic").toUpperCase(), accountNumber: text(form, "accountNumber"), bankInstructions: text(form, "bankInstructions"),
      depositCategoryId: idOrNull(form, "depositCategoryId"), totalCategoryId: idOrNull(form, "totalCategoryId"),
      mobileMoneyAccountId: idOrNull(form, "mobileMoneyAccountId"), bankTransferAccountId: idOrNull(form, "bankTransferAccountId"), journalId: idOrNull(form, "journalId"),
    },
  });
  if (!r.ok) return { error: errorMessage(r) };
  revalidatePath("/finance/payments");
  return { ok: "Réglages de paiement enregistrés." };
}
