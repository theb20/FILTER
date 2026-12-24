"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { inputCls } from "./ui/ui";
import { uploadImage } from "./ui/image-upload";
import type { Localized } from "@/lib/types";

const LANGS = [
  { code: "fr", label: "Français" },
  { code: "en", label: "Anglais" },
  { code: "es", label: "Espagnol" },
] as const;
type Lang = (typeof LANGS)[number]["code"];
const MAX_IMAGES = 20;

/** Description localisée avec insertion directe d'images téléversées au curseur. */
export function ProductDescriptionFields({ value }: { value?: Localized | null }) {
  const [values, setValues] = useState<Record<Lang, string>>(() => ({
    fr: value?.fr ?? "",
    en: value?.en ?? "",
    es: value?.es ?? "",
  }));
  const [busy, setBusy] = useState<Lang | null>(null);
  const [messages, setMessages] = useState<Record<Lang, { text: string; error: boolean }>>({
    fr: { text: "", error: false },
    en: { text: "", error: false },
    es: { text: "", error: false },
  });
  const textareas = useRef<Partial<Record<Lang, HTMLTextAreaElement | null>>>({});
  const fileInputs = useRef<Partial<Record<Lang, HTMLInputElement | null>>>({});

  const addImages = async (lang: Lang, files: File[]) => {
    if (!files.length) return;
    if (files.length > MAX_IMAGES) {
      setMessages((current) => ({ ...current, [lang]: { text: `Sélectionnez ${MAX_IMAGES} images maximum à la fois.`, error: true } }));
      return;
    }
    const invalid = files.find((file) => !/^image\/(png|jpeg|webp)$/.test(file.type));
    if (invalid) {
      setMessages((current) => ({ ...current, [lang]: { text: `${invalid.name} : seuls PNG, JPEG et WebP sont acceptés.`, error: true } }));
      return;
    }

    const textarea = textareas.current[lang];
    const start = textarea?.selectionStart ?? values[lang].length;
    const end = textarea?.selectionEnd ?? start;
    const snippets: string[] = [];
    let failure = "";
    setBusy(lang);
    setMessages((current) => ({ ...current, [lang]: { text: "", error: false } }));

    for (const file of files) {
      try {
        const url = (await uploadImage(file)).replace(/\(/g, "%28").replace(/\)/g, "%29");
        const alt = file.name.replace(/\.[^.]+$/, "").replace(/[\[\]\r\n]/g, "").trim() || "Image";
        snippets.push(`![${alt}](${url})`);
      } catch (error) {
        failure = `${file.name} : ${error instanceof Error ? error.message : "Téléversement impossible."}`;
        break;
      }
    }

    if (snippets.length) {
      const insertion = snippets.join("\n\n");
      const before = values[lang].slice(0, start);
      const after = values[lang].slice(end);
      const prefix = before && !before.endsWith("\n\n") ? "\n\n" : "";
      const suffix = after && !after.startsWith("\n\n") ? "\n\n" : "";
      const cursor = before.length + prefix.length + insertion.length;
      setValues((current) => ({
        ...current,
        [lang]: current[lang].slice(0, start) + prefix + insertion + suffix + current[lang].slice(end),
      }));
      requestAnimationFrame(() => {
        const field = textareas.current[lang];
        field?.focus();
        field?.setSelectionRange(cursor, cursor);
      });
    }

    setMessages((current) => ({
      ...current,
      [lang]: {
        text: failure
          ? `${snippets.length} image(s) ajoutée(s). Échec : ${failure}`
          : `${snippets.length} image(s) insérée(s) dans la description.`,
        error: Boolean(failure),
      },
    }));
    setBusy(null);
  };

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-night">Description (facultatif)</legend>
      <p className="text-xs text-slate">Sélectionnez une ou plusieurs images : elles seront téléversées puis insérées à la position du curseur.</p>
      {LANGS.map(({ code, label }) => (
        <div key={code} className="space-y-1.5">
          <label htmlFor={`description-${code}`} className="block text-xs text-slate">{label}</label>
          <textarea
            ref={(field) => { textareas.current[code] = field; }}
            id={`description-${code}`}
            name={`description_${code}`}
            rows={4}
            value={values[code]}
            onChange={(event) => setValues((current) => ({ ...current, [code]: event.target.value }))}
            disabled={busy === code}
            className={inputCls.replace("mt-1.5", "mt-0")}
          />
          <button
            type="button"
            onClick={() => fileInputs.current[code]?.click()}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium text-night transition hover:bg-page disabled:opacity-50"
          >
            {busy === code ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <ImagePlus size={15} aria-hidden />}
            Ajouter des images
          </button>
          <input
            ref={(field) => { fileInputs.current[code] = field; }}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              void addImages(code, files);
            }}
          />
          {messages[code].text && <p role={messages[code].error ? "alert" : "status"} className={`text-xs ${messages[code].error ? "text-danger" : "text-slate"}`}>{messages[code].text}</p>}
        </div>
      ))}
      <p className="text-xs text-slate">Images enregistrées dans la description avec la syntaxe Markdown ; le français reste la langue de repli.</p>
    </fieldset>
  );
}
