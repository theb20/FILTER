"use client";
/* eslint-disable @next/next/no-img-element */

import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { uploadImage } from "./ui/image-upload";
import { useNotifications } from "./ui/notifications";

type ProductMedia = { url: string; alt: string };
const MAX_IMAGES = 50;
const buttonCls = "inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium text-night transition hover:bg-page disabled:opacity-50";

export function ProductMediaPicker({ value }: { value: { url: string; alt: string | null }[] }) {
  const { notify } = useNotifications();
  const [items, setItems] = useState<ProductMedia[]>(() => value.map(({ url, alt }) => ({ url, alt: alt ?? "" })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [urlDraft, setUrlDraft] = useState("");
  const [altDraft, setAltDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const addImages = async (files: File[]) => {
    if (!files.length) return;
    if (items.length + files.length > MAX_IMAGES) {
      const message = `50 images maximum par produit. Il en reste ${MAX_IMAGES - items.length} possible(s).`;
      setError(message);
      notify(message, "error");
      return;
    }
    const invalid = files.find((file) => !/^image\/(png|jpeg|webp)$/.test(file.type));
    if (invalid) {
      const message = `${invalid.name} : seuls PNG, JPEG et WebP sont acceptés.`;
      setError(message);
      notify(message, "error");
      return;
    }

    setBusy(true);
    setError("");
    let uploaded = 0;
    try {
      for (const file of files) {
        const url = await uploadImage(file);
        const alt = file.name.replace(/\.[^.]+$/, "").slice(0, 300);
        setItems((current) => [...current, { url, alt }]);
        uploaded++;
      }
      notify(`${uploaded} image(s) ajoutée(s). Pensez à enregistrer le produit.`, "info");
    } catch (e) {
      const message = e instanceof Error ? e.message : "Téléversement impossible.";
      setError(uploaded ? `${uploaded} image(s) ajoutée(s). Échec : ${message}` : message);
      notify(uploaded ? `${uploaded} image(s) ajoutée(s). Échec : ${message}` : message, "error");
    } finally {
      setBusy(false);
    }
  };

  const addUrl = () => {
    const url = urlDraft.trim();
    if (!/^https?:\/\/\S+$/i.test(url) || url.length > 2000 || /["<>]/.test(url)) {
      setError("Saisissez une adresse http(s) valide.");
      notify("Saisissez une adresse http(s) valide.", "error");
      return;
    }
    if (items.length >= MAX_IMAGES) {
      setError("50 images maximum par produit.");
      notify("50 images maximum par produit.", "error");
      return;
    }
    setItems((current) => [...current, { url, alt: altDraft.trim().slice(0, 300) }]);
    setUrlDraft("");
    setAltDraft("");
    setError("");
    notify("Image ajoutée. Pensez à enregistrer le produit.", "info");
  };

  const serialized = items.map(({ url, alt }) => `${url}${alt.trim() ? ` ; ${alt.trim().replace(/[\r\n]/g, " ")}` : ""}`).join("\n");

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-night">Images du produit <span className="font-normal text-slate">({items.length}/{MAX_IMAGES})</span></p>
      <p className="text-xs text-slate">Sélectionnez plusieurs images en une fois. PNG, JPEG ou WebP, 5 Mo maximum par image.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonCls} onClick={() => input.current?.click()} disabled={busy || items.length >= MAX_IMAGES}>
          {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <ImagePlus size={15} aria-hidden />}
          {busy ? "Téléversement…" : "Ajouter des images"}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          hidden
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void addImages(files);
          }}
        />
      </div>

      <details className="text-sm">
        <summary className="w-fit cursor-pointer text-link">Ou ajouter une image par adresse</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
          <input value={urlDraft} onChange={(event) => setUrlDraft(event.target.value)} placeholder="https://…" aria-label="Adresse de l’image" className="min-w-0 rounded-lg border border-line px-3 py-2 text-sm text-night" />
          <input value={altDraft} onChange={(event) => setAltDraft(event.target.value)} maxLength={300} placeholder="Texte alternatif" aria-label="Texte alternatif" className="min-w-0 rounded-lg border border-line px-3 py-2 text-sm text-night" />
          <button type="button" className={buttonCls} onClick={addUrl} disabled={busy}>Ajouter</button>
        </div>
      </details>

      {items.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {items.map((item, index) => (
            <li key={`${item.url}-${index}`} className="flex min-w-0 gap-3 rounded-lg border border-line bg-page p-2">
              <img src={item.url} alt={item.alt} className="h-16 w-16 shrink-0 rounded-md border border-line bg-white object-contain" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs text-slate">Image {index + 1}</p>
                <input
                  value={item.alt}
                  onChange={(event) => setItems((current) => current.map((media, i) => i === index ? { ...media, alt: event.target.value } : media))}
                  maxLength={300}
                  placeholder="Texte alternatif (facultatif)"
                  aria-label={`Texte alternatif de l’image ${index + 1}`}
                  className="mt-1 w-full rounded-md border border-line bg-white px-2 py-1.5 text-xs text-night"
                />
              </div>
              <button
                type="button"
                className="self-start rounded-full bg-white p-1 text-danger shadow"
                onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
                aria-label={`Retirer l’image ${index + 1}`}
                disabled={busy}
              >
                <X size={15} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input type="hidden" name="media" value={serialized} />
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}
