import { inputCls } from "@/components/ui/ui";
import { LocalizedFields } from "./localized-fields";
import { ProductDescriptionFields } from "./product-description-fields";
import { ProductMediaPicker } from "./product-media-picker";
import { ATTRIBUTE_TYPE_LABEL, type AttributeDef, type Brand, type Product, type Sector } from "@/lib/types";

const label = (l: Record<string, string>) => l.fr ?? Object.values(l)[0] ?? "";
const refsText = (p?: Product) => (p?.crossReferences ?? []).map((x) => `${x.brand} ; ${x.number} ; ${x.kind}`).join("\n");
const num = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

function Panel({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-xl border border-line bg-white p-5 shadow-card">
      <legend className="px-2 text-base font-semibold text-night">{title}</legend>
      {description && <p className="mb-4 text-sm text-slate">{description}</p>}
      <div className="space-y-4">{children}</div>
    </fieldset>
  );
}

function AttrInput({ def, value }: { def: AttributeDef; value?: string | number | boolean }) {
  const name = `attr_${def.key}`;
  const title = `${label(def.label)}${def.unit ? ` (${def.unit})` : ""}${def.required ? " *" : ""}`;
  let field: React.ReactNode;
  if (def.type === "boolean") {
    field = (
      <select name={name} defaultValue={value === undefined ? "" : String(value)} className={inputCls}>
        <option value="">—</option><option value="true">Oui</option><option value="false">Non</option>
      </select>
    );
  } else if (def.type === "enum") {
    field = (
      <select name={name} defaultValue={value === undefined ? "" : String(value)} className={inputCls}>
        <option value="">—</option>
        {def.options.map((o) => <option key={o.value} value={o.value}>{label(o.label)}</option>)}
      </select>
    );
  } else {
    field = <input name={name} defaultValue={value === undefined ? "" : String(value)} inputMode={def.type === "number" ? "decimal" : undefined} className={inputCls} />;
  }
  return (
    <label className="block text-sm font-medium text-night">
      {title} <span className="font-normal text-slate">· {ATTRIBUTE_TYPE_LABEL[def.type]}</span>
      {field}
      <input type="hidden" name={`attrtype_${def.key}`} value={def.type} />
    </label>
  );
}

function Num({ name, text, value, hint }: { name: string; text: string; value?: number | null; hint?: string }) {
  return (
    <label className="block text-sm font-medium text-night">{text}
      <input name={name} inputMode="numeric" pattern="[0-9]*" defaultValue={num(value)} className={inputCls} />
      {hint && <span className="mt-1 block text-xs font-normal text-slate">{hint}</span>}
    </label>
  );
}

/** Fiche produit (création et modification). La catégorie est fixée avant d'arriver ici : ses attributs en dépendent. */
export function ProductForm({ product, categoryId, categoryName, defs, brands, sectors }: { product?: Product; categoryId: string; categoryName: string; defs: AttributeDef[]; brands: Brand[]; sectors: Sector[] }) {
  const frozen = !!product?.publishedAt;
  const vals = new Map((product?.attributes ?? []).map((a) => [a.key, a.value]));
  return (
    <div className="space-y-5">
      <input type="hidden" name="categoryId" value={categoryId} />
      {product && <input type="hidden" name="version" value={product.version} />}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-page px-5 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate">Catégorie du produit</p>
          <p className="mt-1 text-base font-semibold text-night">{categoryName}</p>
        </div>
        <p className="text-sm text-slate">{frozen ? "SKU et adresse figés après publication" : "SKU et adresse générés automatiquement si laissés vides"}</p>
      </div>

      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-12">
        <div className="min-w-0 space-y-5 xl:col-span-8">
          <Panel title="Identité du produit" description="Nom, références et marque. Le français est obligatoire ; les autres langues sont facultatives.">
            <LocalizedFields name="name" label="Nom" value={product?.name} multiline />
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-night">SKU
                <input name="sku" defaultValue={product?.sku ?? ""} readOnly={frozen} placeholder="Généré automatiquement" pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*" maxLength={64} className={`${inputCls} ${frozen ? "bg-page" : ""}`} />
                <span className="mt-1 block text-xs font-normal text-slate">{frozen ? "Figé : le produit a été publié." : "Majuscules, chiffres et tirets."}</span>
              </label>
              <label className="block text-sm font-medium text-night">Adresse (slug)
                <input name="slug" defaultValue={product?.slug ?? ""} readOnly={frozen} placeholder="Calculée depuis le nom" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} className={`${inputCls} ${frozen ? "bg-page" : ""}`} />
                <span className="mt-1 block text-xs font-normal text-slate">{frozen ? "Figée : le produit a été publié." : "Minuscules, chiffres et tirets."}</span>
              </label>
              <label className="block text-sm font-medium text-night">Marque
                <select name="brandId" defaultValue={product?.brandId ?? ""} className={inputCls}>
                  <option value="">— Aucune —</option>
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium text-night">Référence constructeur
                <input name="manufacturerRef" defaultValue={product?.manufacturerRef ?? ""} maxLength={100} className={inputCls} />
                <span className="mt-1 block text-xs font-normal text-slate">Unique par marque (espaces et ponctuation ignorés).</span>
              </label>
            </div>
          </Panel>

          <Panel title="Description" description="Décrivez le produit dans chaque langue. Les images ajoutées seront insérées à la position du curseur.">
            <ProductDescriptionFields value={product?.description} />
          </Panel>

          {defs.length > 0 && (
            <Panel title="Caractéristiques" description="Les champs marqués d’un astérisque sont obligatoires pour publier.">
              <div className="grid min-w-0 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                {defs.map((d) => <AttrInput key={d.id} def={d} value={vals.get(d.key)} />)}
              </div>
            </Panel>
          )}

          <Panel title="Images et références croisées" description="Les images s’affichent dans l’ordre où elles sont ajoutées.">
            <ProductMediaPicker value={product?.media ?? []} />
            <label className="block text-sm font-medium text-night">Références croisées <span className="font-normal text-slate">(facultatif)</span>
              <textarea name="crossReferences" rows={3} defaultValue={refsText(product)} placeholder={"SKF ; 6204-2RS ; equivalent"} className={`${inputCls} font-mono text-sm`} />
              <span className="mt-1 block text-xs font-normal text-slate">Une ligne : marque ; numéro ; type (oem, equivalent ou supersedes).</span>
            </label>
          </Panel>
        </div>

        <aside className="min-w-0 space-y-5 xl:col-span-4">
          <Panel title="Prix et disponibilité" description="Informations affichées lors de la commande.">
            <label className="block text-sm font-medium text-night">Mode de prix
              <select name="priceMode" defaultValue={product?.priceMode ?? "fixed"} className={inputCls}>
                <option value="fixed">Prix fixe</option><option value="on_quote">Sur devis</option>
              </select>
            </label>
            <Num name="priceAmount" text="Prix HT (F CFA)" value={product?.priceAmount} hint="Entier, sans décimale. Ignoré pour un produit sur devis." />
            <label className="block text-sm font-medium text-night">Disponibilité
              <select name="fulfillmentMode" defaultValue={product?.fulfillmentMode ?? "stock"} className={inputCls}>
                <option value="stock">Sur stock</option><option value="made_to_order">Fabriqué à la commande</option>
              </select>
            </label>
            <Num name="leadTimeDays" text="Délai (jours)" value={product?.leadTimeDays} hint="Obligatoire si le produit est fabriqué à la commande." />
            <div className="grid gap-4 sm:grid-cols-2">
              <Num name="minOrderQuantity" text="Quantité minimale" value={product?.minOrderQuantity} />
              <label className="block text-sm font-medium text-night">Unité de vente
                <input name="saleUnit" defaultValue={product?.saleUnit ?? ""} placeholder="pièce, lot de 10…" maxLength={50} className={inputCls} />
              </label>
            </div>
          </Panel>

          <Panel title="Dimensions et identification" description="Données facultatives du produit.">
            <label className="block text-sm font-medium text-night">GTIN / EAN
              <input name="gtin" defaultValue={product?.gtin ?? ""} inputMode="numeric" pattern="[0-9]{8,14}" className={inputCls} />
              <span className="mt-1 block text-xs font-normal text-slate">8, 12, 13 ou 14 chiffres.</span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <Num name="weightGrams" text="Poids (grammes)" value={product?.weightGrams} />
              <Num name="lengthMm" text="Longueur (mm)" value={product?.lengthMm} />
              <Num name="widthMm" text="Largeur (mm)" value={product?.widthMm} />
              <Num name="heightMm" text="Hauteur (mm)" value={product?.heightMm} />
            </div>
          </Panel>

          {sectors.length > 0 && (
            <Panel title="Secteurs d’activité" description="Sélectionnez les secteurs concernés.">
              <div className="flex flex-wrap gap-x-5 gap-y-3">
                {sectors.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm text-night">
                    <input type="checkbox" name="sectorIds" value={s.id} defaultChecked={product?.sectorIds.includes(s.id)} />
                    {label(s.name)}
                  </label>
                ))}
              </div>
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}
