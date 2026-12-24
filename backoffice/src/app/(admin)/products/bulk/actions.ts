"use server";

import { revalidatePath } from "next/cache";
import { adminAct, can, errorMessage } from "@/lib/admin";
import { allCategories } from "@/lib/catalog";
import { currentStaff } from "@/lib/staff";
import { localized, optLocalized, parseFulfillment, parsePriceMode, text, toInt, norm, type BulkResult, type BulkRow } from "@/lib/bulk-shared";
import type { Brand, BrandPage, Product, StockPage } from "@/lib/types";

const WAREHOUSE_ID = "00000000-0000-0000-0000-000000000001";
const MAX_STOCK_DELTA = 1_000_000;

async function allBrands(): Promise<Brand[]> {
  const out: Brand[] = [];
  for (let page = 1; page <= 20; page++) {
    const r = await adminAct<BrandPage>("GET", "/admin/brands", { query: { page, pageSize: 100 } });
    if (!r.ok) break;
    out.push(...r.data.items);
    if (page >= r.data.page.totalPages) break;
  }
  return out;
}

async function allStock(): Promise<{ levels: Map<string, number>; error?: string }> {
  const levels = new Map<string, number>();
  for (let page = 1; page <= 1000; page++) {
    const r = await adminAct<StockPage>("GET", "/admin/stock", { query: { page, pageSize: 100 } });
    if (!r.ok) return { levels, error: errorMessage(r) };
    for (const stock of r.data.items) levels.set(stock.productId, stock.onHand);
    if (page >= r.data.page.totalPages) return { levels };
  }
  return { levels, error: "Trop de pages de stock à charger. Réduisez le nombre de produits à modifier." };
}

/** Enregistre en série les lignes du tableur produits : suppressions, modifications (fiche relue puis fusionnée) et créations. */
export async function saveProducts(rows: BulkRow[]): Promise<BulkResult[]> {
  const [{ me }, cats, brands] = await Promise.all([currentStaff(), allCategories("/products/bulk"), allBrands()]);
  const permissions = me?.permissions ?? [];
  const canWriteStock = can(permissions, "inventory:write");
  const canReadStock = can(permissions, "inventory:read");
  const catBySlug = new Map(cats.map((c) => [norm(c.slug), c.id]));
  const brandByKey = new Map<string, string>(brands.flatMap((b) => [[norm(b.slug), b.id], [norm(b.name), b.id]] as [string, string][]));
  const out = new Map<string, BulkResult>();
  const fail = (r: BulkRow, error: string, id?: string) => out.set(r._k, { k: r._k, ok: false, error, id });

  /** Valeurs de la ligne ; `error` si une cellule est invalide. Les cellules de la grille remplacent celles de la fiche. */
  const fields = (r: BulkRow) => {
    const price = toInt(r.priceAmount), lead = toInt(r.leadTimeDays), min = toInt(r.minOrderQuantity);
    const stock = toInt(r.stockQuantity);
    const priceMode = parsePriceMode(r.priceMode), fulfillmentMode = parseFulfillment(r.fulfillmentMode);
    const categoryId = catBySlug.get(norm(r.category));
    const brandKey = norm(r.brand);
    const error =
      !text(r.nameFr) ? "Le nom en français est obligatoire."
      : !categoryId ? `Catégorie « ${text(r.category)} » introuvable (utilisez son identifiant d'URL).`
      : brandKey && !brandByKey.has(brandKey) ? `Marque « ${text(r.brand)} » introuvable.`
      : !priceMode ? "Mode de prix : « Fixe » ou « Sur devis »."
      : !fulfillmentMode ? "Mode de commande : « Stock » ou « Sur commande »."
      : [price, lead, min].some(Number.isNaN) ? "Prix, délai et quantité minimale : des nombres entiers positifs."
      : Number.isNaN(stock) ? "Stock total : un nombre entier positif ou nul est attendu."
      : null;
    return {
      error,
      stockQuantity: stock,
      value: {
        sku: text(r.sku) || null, name: localized(r.nameFr, r.nameEn, r.nameEs), description: optLocalized(r.descFr, r.descEn, r.descEs),
        categoryId, brandId: brandKey ? brandByKey.get(brandKey) ?? null : null, manufacturerRef: text(r.manufacturerRef) || null,
        priceMode, priceAmount: priceMode === "on_quote" ? null : price, fulfillmentMode, leadTimeDays: lead, minOrderQuantity: min,
        saleUnit: text(r.saleUnit) || null, gtin: text(r.gtin) || null,
      },
    };
  };

  const stockRows = rows.filter((r) => !r.del && Object.hasOwn(r, "stockQuantity") && text(r.stockQuantity) !== "");
  const existingStockRows = stockRows.filter((r) => r._id);
  let stockLevels = new Map<string, number>();
  let stockReadError: string | undefined;
  if (stockRows.length && !canWriteStock) {
    for (const row of stockRows) fail(row, "La permission « inventory:write » est nécessaire pour modifier le stock.");
  } else if (existingStockRows.length && !canReadStock) {
    for (const row of existingStockRows) fail(row, "La permission « inventory:read » est nécessaire pour modifier le stock d’un produit existant.");
  } else if (existingStockRows.length) {
    const result = await allStock();
    stockLevels = result.levels;
    stockReadError = result.error;
  }

  for (const r of rows.filter((x) => x.del && x._id)) {
    const res = await adminAct("DELETE", `/admin/products/${r._id}`);
    if (res.ok) out.set(r._k, { k: r._k, ok: true, deleted: true }); else fail(r, errorMessage(res));
  }

  for (const r of rows.filter((x) => !x.del)) {
    if (out.has(r._k)) continue;
    const f = fields(r);
    if (f.error) { fail(r, f.error); continue; }
    const hasStockTarget = Object.hasOwn(r, "stockQuantity") && text(r.stockQuantity) !== "";
    if (hasStockTarget && !canWriteStock) { fail(r, "La permission « inventory:write » est nécessaire pour modifier le stock."); continue; }
    if (hasStockTarget && r._id && !canReadStock) { fail(r, "La permission « inventory:read » est nécessaire pour modifier le stock d’un produit existant."); continue; }
    if (hasStockTarget && stockReadError) { fail(r, `Lecture du stock impossible : ${stockReadError}`); continue; }
    const currentStock = r._id ? stockLevels.get(r._id) ?? 0 : 0;
    const stockDelta = hasStockTarget ? (f.stockQuantity ?? 0) - currentStock : 0;
    if (hasStockTarget && f.stockQuantity !== null && f.stockQuantity > MAX_STOCK_DELTA && !r._id) {
      fail(r, `Le stock initial ne peut pas dépasser ${MAX_STOCK_DELTA} unités en une fois.`);
      continue;
    }
    if (Math.abs(stockDelta) > MAX_STOCK_DELTA) {
      fail(r, `La variation de stock ne peut pas dépasser ${MAX_STOCK_DELTA} unités en une fois.`);
      continue;
    }
    if (stockDelta > 0 && f.value.fulfillmentMode !== "stock") {
      fail(r, "Le stock ne peut être ajouté que si le mode de commande est « Stock ».");
      continue;
    }

    let productId = r._id;
    if (r._id) {
      const cur = await adminAct<Product>("GET", `/admin/products/${r._id}`);
      if (!cur.ok) { fail(r, errorMessage(cur)); continue; }
      const p = cur.data;
      const res = await adminAct<Product>("PUT", `/admin/products/${r._id}`, {
        body: {
          slug: p.slug, weightGrams: p.weightGrams, lengthMm: p.lengthMm, widthMm: p.widthMm, heightMm: p.heightMm, attributes: p.attributes, sectorIds: p.sectorIds,
          media: p.media.map((m) => ({ url: m.url, alt: m.alt })), crossReferences: p.crossReferences, version: p.version,
          ...f.value, sku: f.value.sku ?? p.sku,
        },
      });
      if (!res.ok) { fail(r, errorMessage(res)); continue; }
    } else {
      const res = await adminAct<Product>("POST", "/admin/products", { body: { ...f.value, attributes: [], sectorIds: [], media: [], crossReferences: [], version: null } });
      if (!res.ok) { fail(r, errorMessage(res)); continue; }
      productId = res.data.id;
    }

    if (hasStockTarget && stockDelta !== 0 && productId) {
      const adjustment = await adminAct("POST", "/admin/stock/adjustments", {
        body: {
          productId,
          warehouseId: WAREHOUSE_ID,
          delta: stockDelta,
          reason: r._id ? "correction" : "receipt",
          reference: "Édition en masse",
          note: r._id ? "Stock total modifié depuis l’édition en masse." : "Stock initial saisi à la création en masse.",
        },
      });
      if (!adjustment.ok) {
        fail(r, `Produit enregistré, mais stock non modifié : ${errorMessage(adjustment)}`, productId);
        continue;
      }
    }
    out.set(r._k, { k: r._k, ok: true, id: productId });
  }

  revalidatePath("/products");
  revalidatePath("/stock");
  return rows.map((r) => out.get(r._k) ?? { k: r._k, ok: false, error: "Ignorée." });
}
