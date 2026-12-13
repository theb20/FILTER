"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { adminAct, errorMessage } from "@/lib/admin";
import type { FormState } from "@/components/ui/client";

const WAREHOUSE_ID = "00000000-0000-0000-0000-000000000001";

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export async function adjustStock(_: FormState, form: FormData): Promise<FormState> {
  const productId = text(form, "productId");
  const rawDelta = text(form, "delta");
  const reason = text(form, "reason");
  const delta = Number(rawDelta);
  if (!productId) return { error: "Sélectionnez un produit." };
  if (!/^-?\d+$/.test(rawDelta) || !Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > 1_000_000) {
    return { error: "La variation doit être un entier non nul, entre -1 000 000 et 1 000 000." };
  }
  if (!["receipt", "correction", "damage", "return", "other"].includes(reason)) {
    return { error: "Sélectionnez un motif valide." };
  }

  const r = await adminAct("POST", "/admin/stock/adjustments", {
    body: {
      productId,
      warehouseId: WAREHOUSE_ID,
      delta,
      reason,
      reference: text(form, "reference") || null,
      note: text(form, "note") || null,
    },
  });
  if (!r.ok) return { error: errorMessage(r) };
  revalidatePath("/stock");
  redirect("/stock?ok=adjusted");
}
