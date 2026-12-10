"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { adminAct, errorMessage } from "@/lib/admin";
import type { FormState } from "@/components/ui/client";

// Débloquer une adresse. Geste rare, et conséquent dans les deux sens :
//   — tant qu'une adresse est bloquée, la personne ne reçoit RIEN, pas même un code de vérification : elle
//     est coupée de la récupération de son compte ;
//   — la débloquer alors que la boîte est réellement morte relance les rebonds, ce qui abîme la réputation du
//     domaine d'envoi, donc la distribution des e-mails de tout le monde.
//
// L'adresse est LIÉE à l'action côté serveur (bind) et ne vient pas du formulaire : rien de ce que le
// navigateur envoie ne choisit l'adresse à débloquer.
export async function unblockAddress(email: string, _: FormState, __: FormData): Promise<FormState> {
  const r = await adminAct<{ removed: boolean }>("DELETE", `/admin/suppressions/${encodeURIComponent(email)}`);
  if (!r.ok) return { error: errorMessage(r) };
  revalidatePath("/emails/suppressions");
  redirect(`/emails/suppressions?ok=${r.data.removed ? "unblocked" : "absent"}`);
}
