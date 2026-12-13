// @ts-check
// Règles d'affichage de la vitrine d'accueil : remises, emplacements des bannières, offres en cours, compte à rebours.
// Fonctions pures (aucun appel réseau) : les composants leur passent les données reçues de l'API.

/**
 * Pourcentage de remise entre le prix de référence barré et le prix du produit, arrondi à l'entier.
 * `null` quand il n'y a rien d'honnête à afficher : pas de prix de référence, prix sur devis ou prix de référence non supérieur.
 * @param {number} price @param {number | null | undefined} compareAt @param {boolean} [onQuote]
 */
export function discountPercent(price, compareAt, onQuote = false) {
  if (onQuote || !compareAt || !(price > 0) || compareAt <= price) return null;
  const pct = Math.round((1 - price / compareAt) * 100);
  return pct >= 1 ? pct : null;
}

/**
 * Répartit les cartes du backoffice par emplacement ; une carte sans emplacement va dans le carrousel.
 * @template {{ placement?: string }} C
 * @param {C[]} cards
 */
export function splitHeroCards(cards) {
  /** @type {{ hero: C[], promo: C[], side: C[], wide: C[], floating: C[], shortcut: C[] }} */
  const out = { hero: [], promo: [], side: [], wide: [], floating: [], shortcut: [] };
  for (const c of cards) {
    const key = /** @type {keyof typeof out} */ (c.placement && c.placement in out ? c.placement : "hero");
    out[key].push(c);
  }
  return out;
}

/** Cartes de la mosaïque hero : la carte active est grande, les six suivantes sont ses vignettes. */
export function heroWindow(cards, activeIndex) {
  if (cards.length === 0) return [];
  const start = ((Math.trunc(activeIndex) % cards.length) + cards.length) % cards.length;
  return Array.from({ length: Math.min(cards.length, 7) }, (_, offset) => cards[(start + offset) % cards.length]);
}

/**
 * @typedef {{ id: string, productId: string, placement: "week" | "deal", compareAtPrice?: number, startsAt?: string, endsAt: string }} Offer
 */

/**
 * Offres encore en cours à `now` (l'API filtre déjà ; on refiltre pour qu'une page restée ouverte ne montre pas une offre échue).
 * `week` : la première offre de la semaine ; `deals` : les bonnes affaires ; `byProduct` : l'offre qui porte le prix barré d'un produit.
 * @param {Offer[]} offers @param {number} now
 */
export function indexOffers(offers, now) {
  const live = offers.filter((o) => Date.parse(o.endsAt) > now && (!o.startsAt || Date.parse(o.startsAt) <= now));
  /** @type {Map<string, Offer>} */
  const byProduct = new Map();
  for (const o of live) if (!byProduct.has(o.productId)) byProduct.set(o.productId, o);
  return {
    week: live.find((o) => o.placement === "week") ?? null,
    deals: live.filter((o) => o.placement === "deal"),
    byProduct,
  };
}

/** Temps restant jusqu'à `endsAt`, en [jours, heures, minutes, secondes] (zéro une fois l'échéance passée). @param {string} endsAt @param {number} now */
export function countdownParts(endsAt, now) {
  const s = Math.max(0, Math.floor((Date.parse(endsAt) - now) / 1000));
  return [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
}

/** Part écoulée (0 à 100) de la période d'une offre ; `null` sans date de début. @param {Offer} o @param {number} now */
export function elapsedPercent(o, now) {
  if (!o.startsAt) return null;
  const start = Date.parse(o.startsAt);
  const end = Date.parse(o.endsAt);
  if (!(end > start)) return null;
  return Math.min(100, Math.max(0, Math.round(((now - start) / (end - start)) * 100)));
}

/**
 * Produits d'une catégorie et de ses sous-catégories (le chemin du produit contient le slug).
 * @template {{ category: string, categoryPath: string[] }} P
 * @param {P[]} products @param {string} slug
 */
export function productsInCategory(products, slug) {
  if (!slug) return [];
  return products.filter((p) => p.category === slug || p.categoryPath.includes(slug));
}

/** Note d'un produit à partir de la liste renvoyée par l'API. @param {{ productId: string, average: number, count: number }[]} list */
export function ratingsById(list) {
  return new Map(list.map((r) => [r.productId, { average: r.average, count: r.count }]));
}

/**
 * Onglets des meilleures ventes : un par rayon (catégorie de premier niveau), dans l'ordre du meilleur produit de chaque
 * rayon ; à l'intérieur, l'ordre du classement. @param {{categoryPath: string[], category: string, categoryName: string}[]} items
 * @param {{slug: string, name: string}[]} tree catégories de premier niveau (pour le nom du rayon)
 */
export function bestSellerTabs(items, tree) {
  const names = new Map((tree ?? []).map((c) => [c.slug, c.name]));
  /** @type {Map<string, {slug: string, name: string, products: any[]}>} */
  const tabs = new Map();
  for (const p of items) {
    const slug = p.categoryPath?.[0] || p.category;
    if (!slug) continue;
    if (!tabs.has(slug)) tabs.set(slug, { slug, name: names.get(slug) || p.categoryName || slug, products: [] });
    tabs.get(slug).products.push(p);
  }
  return [...tabs.values()];
}

/** Produits des catégories préférées (rayon ou sous-catégorie) ; sans préférence, tous. @param {string[]} prefs */
export function preferredProducts(products, prefs) {
  if (!prefs?.length) return products;
  const want = new Set(prefs);
  return products.filter((p) => want.has(p.category) || (p.categoryPath ?? []).some((s) => want.has(s)));
}
