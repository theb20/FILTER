// @ts-check
// Filtres, facettes, tri et pagination du catalogue. Fonctions pures : la page ne garde que l'état de l'interface.
// Aucune donnée n'est inventée ici ; tout est calculé à partir des produits renvoyés par le service catalog.

/**
 * @typedef {{
 *   q?: string, cats?: string[], brands?: string[], sectorIds?: Set<string> | null, inStockOnly?: boolean,
 *   minPrice?: number | null, maxPrice?: number | null, minRating?: number, ratings?: Map<string, { average: number }> | null,
 *   promotedOnly?: boolean, promotedIds?: Set<string> | null,
 * }} CatalogFilters
 */

/** Champs sur lesquels porte la recherche texte. @param {any} p */
const haystack = (p) => [p.name, p.reference, p.brand].filter(Boolean).map((v) => String(v).toLowerCase());

/**
 * Le produit passe-t-il les filtres ? `except` neutralise une facette (utile pour compter les autres choix possibles).
 * @param {any} p
 * @param {CatalogFilters} f
 * @param {"q" | "cats" | "brands" | "sectors" | "stock" | "price" | "rating" | "promo" | null} [except]
 */
export function matches(p, f, except = null) {
  const q = (f.q ?? "").trim().toLowerCase();
  if (except !== "q" && q && !haystack(p).some((v) => v.includes(q))) return false;
  if (except !== "cats" && f.cats?.length && !f.cats.some((c) => p.categoryPath.includes(c))) return false;
  if (except !== "brands" && f.brands?.length && !f.brands.includes(p.brand)) return false;
  if (except !== "sectors" && f.sectorIds && !f.sectorIds.has(p.id)) return false;
  if (except !== "stock" && f.inStockOnly && !p.inStock) return false;
  if (except !== "price" && (f.minPrice != null || f.maxPrice != null)) {
    if (p.onQuote || (f.minPrice != null && p.price < f.minPrice) || (f.maxPrice != null && p.price > f.maxPrice)) return false;
  }
  if (except !== "rating" && f.minRating && (f.ratings?.get(p.id)?.average ?? 0) < f.minRating) return false;
  if (except !== "promo" && f.promotedOnly && !f.promotedIds?.has(p.id)) return false;
  return true;
}

/** @param {any[]} products @param {CatalogFilters} f */
export const filterProducts = (products, f) => products.filter((p) => matches(p, f));

/**
 * Nombre de produits par valeur de facette, les autres filtres restant appliqués : le visiteur voit ce que chaque
 * case ajouterait. @param {any[]} products @param {CatalogFilters} f
 * @param {"cats" | "brands"} facet @returns {Record<string, number>}
 */
export function facetCounts(products, f, facet) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const p of products) {
    if (!matches(p, f, facet)) continue;
    const keys = facet === "cats" ? p.categoryPath : [p.brand];
    for (const k of keys) if (k) out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

/** Produits en stock parmi ceux qui passent les autres filtres. @param {any[]} products @param {CatalogFilters} f */
export const inStockCount = (products, f) => products.filter((p) => matches(p, f, "stock") && p.inStock).length;

export const SORTS = /** @type {const} */ (["relevance", "priceAsc", "priceDesc", "nameAsc", "nameDesc"]);
export const isSort = (/** @type {string} */ v) => SORTS.includes(/** @type {any} */ (v));

/**
 * Tri de la liste (copie). « relevance » garde l'ordre du service, en remontant les produits disponibles.
 * Les produits sur devis n'ont pas de prix comparable : ils ferment les tris par prix.
 * @param {any[]} list @param {string} sort @param {string} [locale]
 */
export function sortProducts(list, sort, locale = "fr") {
  const out = [...list];
  const byName = (/** @type {any} */ a, /** @type {any} */ b) => String(a.name).localeCompare(String(b.name), locale, { numeric: true, sensitivity: "base" });
  const byPrice = (/** @type {any} */ a, /** @type {any} */ b) => {
    if (a.onQuote !== b.onQuote) return a.onQuote ? 1 : -1; // « sur devis » toujours en fin de liste
    return a.price - b.price;
  };
  if (sort === "nameAsc") return out.sort(byName);
  if (sort === "nameDesc") return out.sort((a, b) => byName(b, a));
  if (sort === "priceAsc") return out.sort(byPrice);
  if (sort === "priceDesc") return out.sort((a, b) => (a.onQuote !== b.onQuote ? (a.onQuote ? 1 : -1) : b.price - a.price));
  return out.sort((a, b) => Number(b.inStock) - Number(a.inStock));
}

/** Découpe en pages. La page demandée est ramenée dans les bornes. @param {any[]} list */
export function paginate(list, page, perPage) {
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  const current = Math.min(Math.max(1, page), pages);
  const from = (current - 1) * perPage;
  return { items: list.slice(from, from + perPage), page: current, pages, from, to: Math.min(from + perPage, list.length), total: list.length };
}

/**
 * Numéros de page à afficher : début, fin, et une fenêtre autour de la page courante ; `0` marque une coupure.
 * @returns {number[]}
 */
export function pageWindow(page, pages, span = 1) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, pages]);
  for (let i = page - span; i <= page + span; i++) if (i >= 1 && i <= pages) keep.add(i);
  const sorted = [...keep].sort((a, b) => a - b);
  /** @type {number[]} */
  const out = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push(0);
    out.push(n);
  });
  return out;
}
