"use server";

import { revalidatePath } from "next/cache";
import { adminAct, errorMessage } from "@/lib/admin";
import type { NotificationTemplate, NotificationTemplatePreview } from "@/lib/types";

/** Ce qu'un brouillon porte : tout le gabarit sauf la date, qui est posée par le service. */
export type TemplateDraft = Omit<NotificationTemplate, "updatedAt">;

// Normalisation côté serveur : l'éditeur envoie ce que la personne a tapé, le service reçoit du propre.
// Les lignes vides des listes sont retirées ici et nulle part ailleurs, pour que la relecture et
// l'enregistrement portent exactement le même texte.
function clean(d: TemplateDraft): TemplateDraft {
  const lines = (v: string[]) => v.map((l) => l.trim()).filter(Boolean);
  return {
    key: d.key,
    locale: d.locale,
    subject: d.subject.trim(),
    preheader: d.preheader.trim(),
    title: d.title.trim(),
    paragraphs: lines(d.paragraphs),
    ctaLabel: d.ctaLabel.trim(),
    ctaPath: d.ctaPath.trim(),
    ctaBase: d.ctaBase,
    note: d.note.trim(),
    rowFields: lines(d.rowFields),
  };
}

export async function saveTemplate(d: TemplateDraft): Promise<{ error?: string; saved?: NotificationTemplate }> {
  const body = clean(d);
  if (!body.subject) return { error: "L'objet est obligatoire : sans lui, le message arrive sans titre." };
  const r = await adminAct<NotificationTemplate>("PUT", "/admin/notification-templates", { body });
  if (!r.ok) return { error: errorMessage(r) };
  revalidatePath("/emails/templates");
  return { saved: r.data };
}

/** Relire le BROUILLON tel qu'il serait reçu : rien n'est enregistré, aucun e-mail ne part. */
export async function previewTemplate(d: TemplateDraft): Promise<{ error?: string; preview?: NotificationTemplatePreview }> {
  const r = await adminAct<NotificationTemplatePreview>("POST", "/admin/notification-templates/preview", { body: clean(d) });
  if (!r.ok) return { error: errorMessage(r) };
  return { preview: r.data };
}
