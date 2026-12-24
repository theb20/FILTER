"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { DataSheetGrid, checkboxColumn, intColumn, keyColumn, textColumn, type Column } from "react-datasheet-grid";
import "react-datasheet-grid/dist/style.css";
import { Download, ImagePlus, Loader2, Plus, Save, Upload } from "lucide-react";
import { btnCls, btnGhostCls, selectCls } from "@/components/ui/ui";
import { matchHeaders, text, type BulkCol, type BulkResult, type BulkRow } from "@/lib/bulk-shared";
import { uploadImage } from "@/components/ui/image-upload";
import { useNotifications } from "@/components/ui/notifications";

type DescriptionImageField = { id: string; title: string };
const MAX_DESCRIPTION_IMAGES = 20;

let seq = 0;
const uid = () => `r${Date.now().toString(36)}${(seq++).toString(36)}`;

const dataCols = (cols: BulkCol[]) => cols.filter((c) => !c.readOnly);
const snapshot = (row: BulkRow, cols: BulkCol[]) => JSON.stringify(dataCols(cols).map((c) => row[c.id] ?? (c.kind === "check" ? false : c.kind === "int" ? null : "")));
const isBlank = (row: BulkRow, cols: BulkCol[]) => !row._id && dataCols(cols).every((c) => { const v = row[c.id]; return v === "" || v === null || v === undefined || v === false; });
const blank = (cols: BulkCol[]): BulkRow => ({ _k: uid(), _msg: "", ...Object.fromEntries(cols.map((c) => [c.id, c.kind === "check" ? false : c.kind === "int" ? null : ""])) });

/** Éditeur de type tableur (copier-coller depuis Excel, recopie vers le bas, annuler/rétablir) pour créer, modifier et supprimer en série. */
export default function BulkGrid({ cols, initial, keyCol, save, fileName, noun, descriptionImageFields }: {
  cols: BulkCol[]; initial: Record<string, unknown>[]; keyCol: string; fileName: string; noun: string;
  save: (rows: BulkRow[]) => Promise<BulkResult[]>;
  descriptionImageFields?: DescriptionImageField[];
}) {
  const { notify } = useNotifications();
  const [rows, setRows] = useState<BulkRow[]>(() => [...initial.map((r) => { const row = { ...r, _k: uid(), _msg: "" } as BulkRow; row._orig = snapshot(row, cols); return row; }), blank(cols)]);
  const [info, setInfo] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);
  const imageFile = useRef<HTMLInputElement>(null);
  const [imageTarget, setImageTarget] = useState("");
  const [imageField, setImageField] = useState(descriptionImageFields?.[0]?.id ?? "");
  const [imageBusy, setImageBusy] = useState(false);

  const columns = useMemo<Column<BulkRow>[]>(() => [
    ...cols.map((c): Column<BulkRow> => ({
      ...keyColumn<BulkRow, string>(c.id, (c.kind === "int" ? intColumn : c.kind === "check" ? checkboxColumn : textColumn) as never),
      title: c.title, minWidth: c.width ?? 150, disabled: c.readOnly,
    })),
    { ...keyColumn<BulkRow, string>("_msg", textColumn as never), title: "État", minWidth: 220, disabled: true },
  ] as Column<BulkRow>[], [cols]);

  const state = (r: BulkRow) => (r.del ? "del" : isBlank(r, cols) ? "blank" : !r._id ? "new" : snapshot(r, cols) !== r._orig ? "edit" : "same");
  const pendingCount = rows.filter((r) => ["new", "edit", "del"].includes(state(r))).length;
  const imageRows = rows.filter((r) => !r.del && !isBlank(r, cols));
  const effectiveImageTarget = imageRows.some((r) => r._k === imageTarget) ? imageTarget : imageRows[0]?._k ?? "";
  const effectiveImageField = descriptionImageFields?.some((field) => field.id === imageField)
    ? imageField
    : descriptionImageFields?.[0]?.id ?? "";
  const report = (kind: "ok" | "error", text: string, level: "success" | "error" | "warning" | "info" = kind === "ok" ? "success" : "error") => {
    setInfo({ kind, text });
    notify(text, level);
  };

  const onChange = (next: BulkRow[], ops: { type: string; fromRowIndex: number; toRowIndex: number }[]) => {
    // Les lignes déjà enregistrées ne se retirent pas de la grille : on coche « Supprimer ».
    for (const op of ops) {
      if (op.type === "DELETE" && rows.slice(op.fromRowIndex, op.toRowIndex).some((r) => r._id)) {
        report("error", "Une ligne déjà enregistrée ne se retire pas ici : cochez la case « Supprimer » puis enregistrez.");
        return;
      }
    }
    setInfo(null);
    setRows(next);
  };

  const run = () => {
    const todo = rows.filter((r) => ["new", "edit", "del"].includes(state(r)));
    if (todo.length === 0) { report("error", "Aucune modification à enregistrer."); return; }
    const del = todo.filter((r) => r.del).length;
    if (del > 0 && !window.confirm(`Supprimer définitivement ${del} ${noun} ? Cette action est irréversible.`)) return;
    start(async () => {
      let results: BulkResult[];
      try {
        results = await save(todo.map((r) => ({ ...r, _msg: undefined, _orig: undefined })));
      } catch {
        report("error", "Enregistrement impossible : service indisponible ou session expirée. Réessayez.");
        return;
      }
      const by = new Map(results.map((x) => [x.k, x]));
      setRows((cur) => cur.flatMap((r): BulkRow[] => {
        const x = by.get(r._k);
        if (!x) return [r];
        if (x.deleted) return [];
        if (!x.ok) return [{ ...r, ...(x.id ? { _id: x.id } : {}), _msg: `✗ ${x.error ?? "Refusé"}` }];
        const done = { ...r, _id: x.id ?? r._id, _msg: "✓ Enregistré" };
        done._orig = snapshot(done, cols);
        return [done];
      }));
      const ok = results.filter((x) => x.ok).length;
      const ko = results.length - ok;
      const message = `${ok} ligne(s) enregistrée(s)${ko ? `, ${ko} en erreur (voir la colonne « État »).` : "."}`;
      report(ko ? "error" : "ok", message, ko && ok ? "warning" : ko ? "error" : "success");
    });
  };

  const importFile = async (f: File) => {
    try {
      const { readSheet } = await import("read-excel-file/browser");
      const sheet = (await readSheet(f)) as unknown[][];
      if (sheet.length < 2) { report("error", "La feuille est vide : la première ligne doit contenir les titres des colonnes."); return; }
      const map = matchHeaders(sheet[0], cols);
      if (!map.includes(keyCol)) {
        const k = cols.find((c) => c.id === keyCol)?.title;
        report("error", `Colonne « ${k} » introuvable dans la première ligne de la feuille.`);
        return;
      }
      const next = rows.filter((r) => !isBlank(r, cols));
      const index = new Map(next.filter((r) => r._id).map((r, i) => [text(r[keyCol]).toLowerCase(), i]));
      let added = 0, updated = 0;
      for (const line of sheet.slice(1)) {
        const values: Record<string, unknown> = {};
        map.forEach((id, i) => {
          if (!id) return;
          const c = cols.find((x) => x.id === id)!;
          if (c.readOnly) return;
          const v = line[i];
          if (v === null || v === undefined || v === "") return;
          values[id] = c.kind === "int" ? (Number.isFinite(Number(v)) ? Number(v) : v) : c.kind === "check" ? ["1", "true", "oui", "x", "vrai"].includes(String(v).toLowerCase()) : String(v).trim();
        });
        const key = text(values[keyCol]).toLowerCase();
        if (!key) continue;
        const at = index.get(key);
        if (at !== undefined) { next[at] = { ...next[at], ...values }; updated++; } else { next.push({ ...blank(cols), ...values }); added++; }
      }
      setRows([...next, blank(cols)]);
      const message = `Import terminé : ${added} nouvelle(s) ligne(s), ${updated} mise(s) à jour. Relisez puis cliquez sur « Enregistrer ».`;
      report("ok", message, "info");
    } catch {
      report("error", "Fichier illisible : utilisez un classeur Excel .xlsx.");
    }
  };

  const exportFile = async () => {
    try {
      const { default: writeXlsxFile } = await import("write-excel-file/browser");
      const head = cols.map((c) => ({ value: c.title, fontWeight: "bold" as const }));
      const body = rows.filter((r) => !isBlank(r, cols)).map((r) => cols.map((c) => { const v = r[c.id]; return v === "" || v === undefined ? null : c.kind === "check" ? (v ? "oui" : "") : (v as string | number | null); }));
      await writeXlsxFile([head, ...body] as never).toFile(fileName);
      notify("Fichier Excel exporté.", "success");
    } catch (error) {
      report("error", error instanceof Error ? `Export impossible : ${error.message}` : "Export Excel impossible.");
    }
  };

  const appendDescriptionImages = async (files: File[]) => {
    const target = rows.find((r) => r._k === effectiveImageTarget);
    const field = descriptionImageFields?.find((item) => item.id === effectiveImageField);
    if (!target || !field) {
      report("error", "Choisissez une ligne produit et une langue avant d'ajouter des images.");
      return;
    }
    if (!files.length) return;
    if (files.length > MAX_DESCRIPTION_IMAGES) {
      report("error", `Sélectionnez ${MAX_DESCRIPTION_IMAGES} images maximum à la fois.`);
      return;
    }
    const invalid = files.find((item) => !/^image\/(png|jpeg|webp)$/.test(item.type));
    if (invalid) {
      report("error", `${invalid.name} : seuls PNG, JPEG et WebP sont acceptés.`);
      return;
    }

    setImageBusy(true);
    setInfo(null);
    const snippets: string[] = [];
    let failure = "";
    for (const item of files) {
      try {
        const url = (await uploadImage(item)).replace(/\(/g, "%28").replace(/\)/g, "%29");
        const alt = item.name.replace(/\.[^.]+$/, "").replace(/[\[\]\r\n]/g, "").trim() || "Image";
        snippets.push(`![${alt}](${url})`);
      } catch (error) {
        failure = `${item.name} : ${error instanceof Error ? error.message : "Téléversement impossible."}`;
        break;
      }
    }

    if (snippets.length) {
      const addition = snippets.join("\n\n");
      setRows((current) => current.map((row) => {
        if (row._k !== target._k) return row;
        const existing = text(row[field.id]);
        return { ...row, [field.id]: existing ? `${existing}\n\n${addition}` : addition };
      }));
    }
    setInfo({
      kind: failure ? "error" : "ok",
      text: failure
        ? `${snippets.length} image(s) ajoutée(s). Échec : ${failure}`
        : `${snippets.length} image(s) insérée(s) dans « ${field.title} ». Cliquez sur « Enregistrer » pour sauvegarder.`,
    });
    notify(failure ? `${snippets.length} image(s) ajoutée(s). Échec : ${failure}` : `${snippets.length} image(s) insérée(s) dans « ${field.title} ». Cliquez sur « Enregistrer » pour sauvegarder.`, failure ? "warning" : "info");
    setImageBusy(false);
  };

  return (
    <div data-guide="bulk-grid">
      <style>{`.dsg-container{--dsg-border-color:#d9dee5}.bulk-new .dsg-cell{background:#eaf5ff}.bulk-edit .dsg-cell{background:#fff7dd}.bulk-del .dsg-cell{background:#fde8e8;text-decoration:line-through}.bulk-err .dsg-cell:last-child{color:#b42318;font-weight:600}.bulk-ok .dsg-cell:last-child{color:#067647;font-weight:600}`}</style>
      <div data-guide="bulk-toolbar" className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={run} disabled={pending || pendingCount === 0} className={`${btnCls} disabled:opacity-50`}><Save size={16} aria-hidden /> {pending ? "Enregistrement…" : `Enregistrer${pendingCount ? ` (${pendingCount})` : ""}`}</button>
        <button type="button" onClick={() => setRows((r) => [...r, ...Array.from({ length: 10 }, () => blank(cols))])} className={btnGhostCls}><Plus size={16} aria-hidden /> 10 lignes</button>
        <button type="button" onClick={() => file.current?.click()} className={btnGhostCls}><Upload size={16} aria-hidden /> Importer un .xlsx</button>
        <button type="button" onClick={exportFile} className={btnGhostCls}><Download size={16} aria-hidden /> Exporter en .xlsx</button>
        <input ref={file} type="file" accept=".xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
        <span className="ml-auto text-sm text-slate">{rows.filter((r) => !isBlank(r, cols)).length} ligne(s) · {pendingCount} en attente</span>
      </div>
      {descriptionImageFields && descriptionImageFields.length > 0 && (
        <section className="mb-3 rounded-xl border border-line bg-white p-4">
          <h2 className="text-sm font-semibold text-night">Ajouter plusieurs images à une description</h2>
          <p className="mt-1 text-xs text-slate">Les images seront téléversées et ajoutées à la description du produit choisi. Répétez l’opération pour une autre ligne, puis enregistrez le tableur.</p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="min-w-[220px] flex-1 text-xs font-medium text-slate">
              Produit
              <select value={effectiveImageTarget} onChange={(event) => setImageTarget(event.target.value)} disabled={imageRows.length === 0 || imageBusy} className={`${selectCls} mt-1 block w-full`}>
                {imageRows.length === 0 && <option value="">Aucune ligne produit</option>}
                {imageRows.map((row) => {
                  const sku = text(row[keyCol]);
                  const name = text(row.nameFr);
                  return <option key={row._k} value={row._k}>{[sku, name].filter(Boolean).join(" — ") || "Nouvelle ligne"}</option>;
                })}
              </select>
            </label>
            <label className="min-w-[150px] text-xs font-medium text-slate">
              Langue de la description
              <select value={effectiveImageField} onChange={(event) => setImageField(event.target.value)} disabled={imageBusy} className={`${selectCls} mt-1 block w-full`}>
                {descriptionImageFields.map((field) => <option key={field.id} value={field.id}>{field.title}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => imageFile.current?.click()} disabled={imageBusy || !effectiveImageTarget} className={btnGhostCls}>
              {imageBusy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <ImagePlus size={16} aria-hidden />}
              {imageBusy ? "Téléversement…" : "Choisir plusieurs images"}
            </button>
            <input ref={imageFile} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              void appendDescriptionImages(files);
            }} />
          </div>
        </section>
      )}
      {info && <p role={info.kind === "error" ? "alert" : "status"} className={`mb-3 rounded-lg px-3 py-2 text-sm ${info.kind === "ok" ? "bg-ok/10 text-ok" : "bg-danger/10 text-danger"}`}>{info.text}</p>}
      <DataSheetGrid<BulkRow>
        value={rows}
        onChange={onChange as never}
        columns={columns}
        height={620}
        rowHeight={36}
        autoAddRow
        createRow={() => blank(cols)}
        duplicateRow={({ rowData }) => ({ ...rowData, _k: uid(), _id: undefined, _orig: undefined, _msg: "", del: false })}
        rowClassName={({ rowData }) => ((r) => (r._msg?.startsWith("✗") ? "bulk-err" : r._msg?.startsWith("✓") ? "bulk-ok" : "") + ` bulk-${state(r)}`)(rowData)}
        addRowsComponent={false}
      />
      <p className="mt-3 text-xs text-slate">Collez directement depuis Excel (Ctrl/⌘+V), tirez la poignée d&apos;une cellule pour recopier, Ctrl/⌘+Z pour annuler. Jaune : modifiée · bleu : nouvelle · rouge : à supprimer.</p>
    </div>
  );
}
