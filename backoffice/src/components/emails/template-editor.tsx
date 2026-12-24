"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, Eye, Monitor, Save, Smartphone } from "lucide-react";
import { btnCls, btnGhostCls, inputCls, selectCls } from "@/components/ui/ui";
import { previewTemplate, saveTemplate, type TemplateDraft } from "@/app/(admin)/emails/templates/actions";
import type { NotificationTemplate, NotificationTemplatePreview } from "@/lib/types";
import { useNotifications } from "@/components/ui/notifications";

/** Les listes s'éditent une valeur par ligne : c'est la forme la plus lisible d'un tableau de texte. */
const toText = (v: string[]) => v.join("\n");
const toList = (v: string) => v.split("\n");

function Label({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-medium text-night">
      {label}
      {children}
      {hint && <span className="mt-1 block text-xs font-normal text-slate">{hint}</span>}
    </label>
  );
}

const areaCls = `${inputCls} min-h-28 font-mono text-sm leading-6`;

/**
 * Éditeur d'un gabarit d'e-mail. La clé et la langue ne sont PAS modifiables : elles désignent l'e-mail que
 * le moteur ira chercher, et sont imposées par la table des règles. Seul le contenu change.
 */
export default function TemplateEditor({ template, canWrite, initial }: { template: NotificationTemplate; canWrite: boolean; initial: NotificationTemplatePreview | null }) {
  const { notify } = useNotifications();
  const [subject, setSubject] = useState(template.subject);
  const [preheader, setPreheader] = useState(template.preheader);
  const [title, setTitle] = useState(template.title);
  const [paragraphs, setParagraphs] = useState(toText(template.paragraphs));
  const [ctaLabel, setCtaLabel] = useState(template.ctaLabel);
  const [ctaPath, setCtaPath] = useState(template.ctaPath);
  const [ctaBase, setCtaBase] = useState<"site" | "backoffice">(template.ctaBase);
  const [note, setNote] = useState(template.note);
  const [rowFields, setRowFields] = useState(toText(template.rowFields));

  // L'aperçu d'arrivée est celui du texte ENREGISTRÉ : la page s'ouvre sur l'e-mail tel qu'il part aujourd'hui.
  const [preview, setPreview] = useState<NotificationTemplatePreview | null>(initial);
  const [previewViewport, setPreviewViewport] = useState<"desktop" | "mobile">("desktop");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const draft = (): TemplateDraft => ({
    key: template.key,
    locale: template.locale,
    subject,
    preheader,
    title,
    paragraphs: toList(paragraphs),
    ctaLabel,
    ctaPath,
    ctaBase,
    note,
    rowFields: toList(rowFields),
  });

  const run = (what: "preview" | "save") =>
    start(async () => {
      setErr("");
      setSaved(false);
      try {
        if (what === "preview") {
          const r = await previewTemplate(draft());
          if (r.error) { setErr(r.error); notify(r.error, "error"); }
          else { setPreview(r.preview ?? null); notify("Aperçu actualisé.", "success"); }
          return;
        }
        const r = await saveTemplate(draft());
        if (r.error) { setErr(r.error); notify(r.error, "error"); }
        else { setSaved(true); notify("Modèle d’e-mail enregistré.", "success"); }
      } catch {
        const message = "Service indisponible ou session expirée. Réessayez.";
        setErr(message);
        notify(message, "error");
      }
    });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <Label label="Objet" hint="Ce que la personne lit dans sa boîte avant d'ouvrir. Obligatoire.">
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} className={inputCls} />
        </Label>
        <Label label="Pré-en-tête" hint="L'aperçu affiché après l'objet par la plupart des messageries. Laissé vide, elles y mettent le début du texte.">
          <input value={preheader} onChange={(e) => setPreheader(e.target.value)} maxLength={200} className={inputCls} />
        </Label>
        <Label label="Titre dans le message">
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={inputCls} />
        </Label>
        <Label label="Paragraphes" hint="Un paragraphe par ligne.">
          <textarea value={paragraphs} onChange={(e) => setParagraphs(e.target.value)} rows={6} className={areaCls} />
        </Label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Label label="Texte du bouton" hint="Vide : aucun bouton n'apparaît.">
            <input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} maxLength={80} className={inputCls} />
          </Label>
          <Label label="Base du lien" hint="L'adresse complète vient de la configuration du service, jamais d'ici.">
            <select value={ctaBase} onChange={(e) => setCtaBase(e.target.value as "site" | "backoffice")} className={`${selectCls} mt-1.5 block w-full`}>
              <option value="site">Site public</option>
              <option value="backoffice">Backoffice</option>
            </select>
          </Label>
        </div>
        <Label label="Chemin du bouton" hint="Doit commencer par « / », par exemple /profil#securite. Un marqueur comme {token} y est remplacé.">
          <input value={ctaPath} onChange={(e) => setCtaPath(e.target.value)} maxLength={300} className={`${inputCls} font-mono text-sm`} />
        </Label>
        <Label label="Note de bas de message" hint="Phrase en petits caractères sous le bouton.">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={areaCls} />
        </Label>
        <Label label="Tableau de détails" hint="Une ligne « champ:Libellé » par entrée, par exemple place:Lieu. La ligne disparaît quand l'événement ne fournit pas le champ.">
          <textarea value={rowFields} onChange={(e) => setRowFields(e.target.value)} rows={4} className={areaCls} />
        </Label>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button type="button" onClick={() => run("preview")} disabled={pending} className={btnGhostCls}>
            <Eye size={16} aria-hidden /> {pending ? "Patientez…" : "Relire"}
          </button>
          {canWrite && (
            <button type="button" onClick={() => run("save")} disabled={pending} className={btnCls}>
              <Save size={16} aria-hidden /> Enregistrer
            </button>
          )}
          {!canWrite && <span className="text-xs text-slate">Lecture seule : la permission « notifications:write » manque.</span>}
        </div>
        {err && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}
        {saved && (
          <p role="status" className="flex items-center gap-2 rounded-lg border border-ok/30 bg-ok/5 px-3 py-2 text-sm text-[#007a52]">
            <CircleCheck size={16} aria-hidden /> Enregistré. Les prochains e-mails de cette clé partiront avec ce texte, sans déploiement.
          </p>
        )}
      </div>

      <div data-guide="email-preview" className="space-y-3">
        <div className="rounded-xl border border-line bg-page p-3">
          <p className="text-sm font-semibold text-night">Marqueurs disponibles</p>
          <p className="mt-1 text-xs text-slate">
            Écrivez-les entre accolades. Un marqueur absent de cette liste est effacé au rendu : c&apos;est presque
            toujours une faute de frappe.
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {(preview?.knownFields ?? []).length === 0 && (
              <span className="text-xs text-slate">Aucun marqueur : la relecture les listera.</span>
            )}
            {(preview?.knownFields ?? []).map((f) => (
              <code key={f} className="rounded border border-line bg-white px-1.5 py-0.5 text-xs text-night">{`{${f}}`}</code>
            ))}
          </div>
        </div>

        {!preview && (
          <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-slate">
            « Relire » affiche ici le message tel qu&apos;il serait reçu, avec des valeurs d&apos;exemple. Rien n&apos;est
            enregistré et aucun e-mail ne part.
          </div>
        )}
        {preview && (
          <>
            {preview.unknownFields.length > 0 && (
              <p role="alert" className="flex items-start gap-2 rounded-lg border border-action-dark/40 bg-action/10 px-3 py-2 text-sm text-night">
                <CircleAlert size={16} className="mt-0.5 shrink-0 text-action-dark" aria-hidden />
                <span>
                  Marqueurs sans valeur, ils seront effacés : {preview.unknownFields.map((f) => `{${f}}`).join(", ")}.
                </span>
              </p>
            )}
            <p className="text-sm text-night">
              <span className="font-semibold">Objet reçu :</span> {preview.subject}
            </p>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-medium text-slate">Aperçu responsive</p>
              <div role="group" aria-label="Format de l'aperçu" className="inline-flex rounded-md border border-line bg-white p-0.5">
                <button
                  type="button"
                  aria-pressed={previewViewport === "desktop"}
                  onClick={() => setPreviewViewport("desktop")}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium ${previewViewport === "desktop" ? "bg-blue-50 text-blue-700" : "text-slate hover:bg-page"}`}
                >
                  <Monitor size={14} aria-hidden /> Ordinateur
                </button>
                <button
                  type="button"
                  aria-pressed={previewViewport === "mobile"}
                  onClick={() => setPreviewViewport("mobile")}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium ${previewViewport === "mobile" ? "bg-blue-50 text-blue-700" : "text-slate hover:bg-page"}`}
                >
                  <Smartphone size={14} aria-hidden /> Mobile
                </button>
              </div>
            </div>
            {/* sandbox="" : aucun script, aucun accès à cette origine. Le corps d'un e-mail est du contenu
                modifiable depuis cette page ; l'exécuter ici en ferait une faille pour les autres membres. */}
            <iframe
              title="Aperçu du message"
              sandbox=""
              srcDoc={preview.html}
              className={`h-[32rem] w-full rounded-xl border border-line bg-white ${previewViewport === "mobile" ? "mx-auto max-w-[390px]" : ""}`}
            />
            <details className="rounded-xl border border-line bg-white p-3">
              <summary className="cursor-pointer text-sm font-medium text-night">Version texte</summary>
              <pre className="mt-2 whitespace-pre-wrap font-mono text-xs text-slate">{preview.text}</pre>
            </details>
          </>
        )}
      </div>
    </div>
  );
}
