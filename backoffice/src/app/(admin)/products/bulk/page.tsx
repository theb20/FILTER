import { redirect } from "next/navigation";
import { adminGet, can } from "@/lib/admin";
import { currentStaff } from "@/lib/staff";
import { allCategories } from "@/lib/catalog";
import type { BulkCol } from "@/lib/bulk-shared";
import { Notice, PageHeader } from "@/components/ui/ui";
import BulkGrid from "@/components/bulk/bulk-grid";
import { PRODUCT_STATUS_LABEL, type BrandPage, type ProductPage, type StockPage } from "@/lib/types";
import { saveProducts } from "./actions";

export const metadata = { title: "Produits — édition en masse" };

const MAX = 1000;
const COLS: BulkCol[] = [
  { id: "sku", title: "SKU", width: 140 },
  { id: "nameFr", title: "Nom (FR)", width: 240, aliases: ["nom", "name"] },
  { id: "nameEn", title: "Nom (EN)", width: 200 },
  { id: "nameEs", title: "Nom (ES)", width: 200 },
  { id: "category", title: "Catégorie (identifiant)", width: 190, aliases: ["categorie", "category"] },
  { id: "brand", title: "Marque", width: 150, aliases: ["brand"] },
  { id: "manufacturerRef", title: "Réf. constructeur", width: 160, aliases: ["reference constructeur"] },
  { id: "priceMode", title: "Prix (Fixe / Sur devis)", width: 170, aliases: ["mode de prix", "price mode"] },
  { id: "priceAmount", title: "Prix HT (F CFA)", width: 140, kind: "int", aliases: ["prix", "prix ht", "price"] },
  { id: "fulfillmentMode", title: "Commande (Stock / Sur commande)", width: 220, aliases: ["mode de commande"] },
  { id: "stockQuantity", title: "Stock total (initial si nouveau)", width: 210, kind: "int", aliases: ["stock", "stock initial", "quantite en stock"] },
  { id: "leadTimeDays", title: "Délai (jours)", width: 120, kind: "int", aliases: ["delai"] },
  { id: "minOrderQuantity", title: "Qté minimale", width: 120, kind: "int" },
  { id: "saleUnit", title: "Unité de vente", width: 130 },
  { id: "gtin", title: "GTIN/EAN", width: 150 },
  { id: "descFr", title: "Description (FR)", width: 260, aliases: ["description"] },
  { id: "descEn", title: "Description (EN)", width: 220 },
  { id: "descEs", title: "Description (ES)", width: 220 },
  { id: "status", title: "Statut", width: 110, readOnly: true },
  { id: "del", title: "Supprimer", width: 100, kind: "check" },
];

export default async function ProductsBulkPage() {
  const { me } = await currentStaff();
  if (!can(me?.permissions ?? [], "catalog:write")) redirect("/denied");
  const canWriteStock = can(me?.permissions ?? [], "inventory:write");
  const canReadStock = can(me?.permissions ?? [], "inventory:read");
  const cols = canWriteStock ? COLS : COLS.filter((col) => col.id !== "stockQuantity");
  const subtitle = canWriteStock
    ? "Un tableur pour créer et modifier plusieurs produits d'un coup (prix, noms, catégories, marques, descriptions, images et stock initial…). Collez vos lignes depuis Excel ou importez un classeur .xlsx."
    : "Un tableur pour créer et modifier plusieurs produits d'un coup (prix, noms, catégories, marques, descriptions et images…). Collez vos lignes depuis Excel ou importez un classeur .xlsx.";
  const [cats, brands] = await Promise.all([allCategories("/products/bulk"), adminGet<BrandPage>("/admin/brands", "/products/bulk", { query: { pageSize: 100 } })]);
  const catSlug = new Map(cats.map((c) => [c.id, c.slug]));
  const brandName = new Map(brands.items.map((b) => [b.id, b.name]));
  const items: ProductPage["items"] = [];
  let total = 0;
  for (let page = 1; items.length < MAX; page++) {
    const r = await adminGet<ProductPage>("/admin/products", "/products/bulk", { query: { page, pageSize: 100 } });
    items.push(...r.items);
    total = r.page.total ?? items.length;
    if (page >= r.page.totalPages) break;
  }
  const stockByProduct = new Map<string, number>();
  if (canWriteStock && canReadStock) {
    for (let page = 1; ; page++) {
      const r = await adminGet<StockPage>("/admin/stock", "/products/bulk", { query: { page, pageSize: 100 } });
      for (const stock of r.items) stockByProduct.set(stock.productId, stock.onHand);
      if (page >= r.page.totalPages) break;
    }
  }
  const initial = items.map((p) => ({
    _id: p.id, sku: p.sku, nameFr: p.name.fr ?? "", nameEn: p.name.en ?? "", nameEs: p.name.es ?? "",
    category: catSlug.get(p.categoryId) ?? "", brand: p.brandId ? brandName.get(p.brandId) ?? "" : "", manufacturerRef: p.manufacturerRef ?? "",
    priceMode: p.priceMode === "on_quote" ? "Sur devis" : "Fixe", priceAmount: p.priceAmount, fulfillmentMode: p.fulfillmentMode === "made_to_order" ? "Sur commande" : "Stock",
    stockQuantity: canWriteStock && canReadStock ? stockByProduct.get(p.id) ?? 0 : null,
    leadTimeDays: p.leadTimeDays, minOrderQuantity: p.minOrderQuantity, saleUnit: p.saleUnit ?? "", gtin: p.gtin ?? "",
    descFr: p.description?.fr ?? "", descEn: p.description?.en ?? "", descEs: p.description?.es ?? "", status: PRODUCT_STATUS_LABEL[p.status], del: false,
  }));
  return (
    <div>
      <PageHeader title="Produits — édition en masse" subtitle={subtitle} breadcrumb={[{ label: "Produits", href: "/products" }, { label: "Édition en masse" }]} />
      {total > items.length && <Notice kind="error">Seuls les {MAX} premiers produits sur {total} sont chargés. Utilisez la recherche de la liste pour cibler les autres.</Notice>}
      {!canWriteStock && <p className="mb-4 rounded-md border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm text-blue-800">Pour ajouter ou modifier le stock depuis ce tableur, votre rôle doit inclure la permission « inventory:write ».</p>}
      {canWriteStock && !canReadStock && <p className="mb-4 rounded-md border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm text-blue-800">Vous pouvez définir le stock initial des nouveaux produits. La permission « inventory:read » est nécessaire pour charger ou modifier le stock des produits existants.</p>}
      <BulkGrid
        cols={cols}
        initial={initial}
        keyCol="sku"
        save={saveProducts}
        fileName="produits.xlsx"
        noun="produit(s)"
        descriptionImageFields={[
          { id: "descFr", title: "Description (FR)" },
          { id: "descEn", title: "Description (EN)" },
          { id: "descEs", title: "Description (ES)" },
        ]}
      />
    </div>
  );
}
