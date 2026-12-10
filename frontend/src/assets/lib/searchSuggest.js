// @ts-check
// Suggestions de la barre de recherche : classement des produits, marques et catégories pour une saisie partielle.
// Fonctions pures, testées dans searchSuggest.test.js. AUCUNE donnée inventée : tout est calculé à partir de ce que
// le service catalog a renvoyé (produits publiés, marques, arbre des catégories).
//
// Pourquoi côté site : le gateway n'expose pas encore /search ni /search/suggest (opérations non implémentées).
// Le jour où elles le seront, seule la source de `buildIndex` changera ; le classement ci-dessous reste la référence
// d'affichage (ordre des sections, libellés, surlignage).

/** Minuscules, sans accents ni signes diacritiques. @param {unknown} s */
export const fold = (s) =>
  String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Forme comparable d'une référence : lettres et chiffres seulement (« SH 63029 » et « sh-63029 » → « sh63029 »). @param {unknown} s */
export const refKey = (s) => fold(s).replace(/[^a-z0-9]/g, "");

/** Mots d'un texte, repliés. @param {unknown} s @returns {string[]} */
export const words = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Distance d'édition (Levenshtein) bornée : s'arrête dès que `max` est dépassé et renvoie alors `max + 1`.
 * Sert à tolérer les fautes de frappe sans coûter cher sur un gros catalogue.
 * @param {string} a @param {string} b @param {number} [max]
 */
export function editDistance(a, b, max = 2) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (row[j] < best) best = row[j];
    }
    if (best > max) return max + 1; // toute la ligne dépasse : inutile de continuer
    prev = row;
  }
  return prev[b.length] > max ? max + 1 : prev[b.length];
}

/**
 * Le mot `word` correspond-il au terme saisi `term`, à une faute près (deux au-delà de 7 caractères) ?
 * Le terme est aussi comparé au début du mot, pour accepter une saisie encore incomplète (« filtr » → « filtration »).
 * @param {string} word @param {string} term
 */
export function near(word, term) {
  if (term.length < 3) return false;
  const max = term.length >= 7 ? 2 : 1;
  if (editDistance(word, term, max) <= max) return true;
  return word.length > term.length && editDistance(word.slice(0, term.length), term, max) <= max;
}

/** Textes d'un produit où la recherche porte, dans l'ordre d'importance. @param {any} p */
const productText = (p) =>
  [p.name, p.brand, p.categoryName, ...(p.compat ?? [])].filter(Boolean).join(" ");

/** Références exactes d'un produit (sa propre référence puis ses références croisées). @param {any} p @returns {string[]} */
const productRefs = (p) => [p.reference, ...(p.crossRefs ?? [])].filter(Boolean).map(refKey).filter(Boolean);

/**
 * Score d'un produit pour la saisie `q` : plus il est haut, plus la correspondance est sûre. `0` = sans rapport.
 * Barème (du plus sûr au plus flou) : référence exacte, début de référence, référence croisée, référence contenue,
 * puis les mots du nom / de la marque / de la catégorie (début de mot, enfin tolérance aux fautes).
 * @param {any} p produit du catalogue (voir adaptSummary)
 * @param {string} q
 */
export function scoreProduct(p, q) {
  const key = refKey(q);
  if (!key) return 0;
  const terms = words(q);
  const [own, ...cross] = productRefs(p);
  const index = words(productText(p));

  let score = 0;
  if (own && own === key) score = 1000;
  else if (cross.includes(key)) score = 900;
  else if (own && key.length >= 3 && own.startsWith(key)) score = 820;
  else if (cross.some((r) => key.length >= 3 && r.startsWith(key))) score = 760;
  else if (own && key.length >= 4 && own.includes(key)) score = 700;
  else if (cross.some((r) => key.length >= 4 && r.includes(key))) score = 650;
  else {
    // Tous les mots saisis doivent être retrouvés : sinon la suggestion n'a pas de rapport avec la demande.
    let typos = 0;
    for (const term of terms) {
      if (index.some((w) => w.startsWith(term))) continue;
      if (index.some((w) => near(w, term))) { typos++; continue; }
      return 0;
    }
    score = 300 + terms.length * 30 - typos * 80;
    if (fold(p.name).startsWith(fold(q).trim())) score += 150; // le nom commence par la saisie
  }
  if (p.inStock) score += 8; // à score égal, ce qui est disponible d'abord
  return score;
}

/** Score d'un libellé simple (marque, catégorie) : début de libellé, début de mot, puis faute de frappe. @param {string} label @param {string} q */
export function scoreLabel(label, q) {
  const l = fold(label);
  const f = fold(q).trim();
  if (!f) return 0;
  if (l === f) return 1000;
  if (l.startsWith(f)) return 800;
  const index = words(label);
  const terms = words(q);
  let typos = 0;
  for (const term of terms) {
    if (index.some((w) => w.startsWith(term))) continue;
    if (index.some((w) => near(w, term))) { typos++; continue; }
    return 0;
  }
  return 400 - typos * 80;
}

/** Lien d'une suggestion produit (même règle que les cartes produit). @param {any} p */
const productPath = (p) => (p.slug ? `/produit/${encodeURIComponent(p.slug)}` : `/card?id=${encodeURIComponent(p.id)}`);

/**
 * @typedef {{
 *   key: string, kind: "product" | "brand" | "category", label: string, sub: string,
 *   image: string | null, to: string, score: number,
 * }} SearchHint
 */

/**
 * Liste classée de suggestions pour la saisie `q`.
 * @param {string} q
 * @param {{ products?: any[], brands?: any[], categories?: {slug: string, name: string}[] }} index
 * @param {{ products?: number, brands?: number, categories?: number }} [limits]
 * @returns {SearchHint[]}
 */
export function suggest(q, index, limits = {}) {
  const query = String(q ?? "").trim();
  if (query.length < 2) return [];
  const max = { products: 6, brands: 3, categories: 3, ...limits };

  /** @type {SearchHint[]} */
  const products = (index.products ?? [])
    .map((p) => ({ p, score: scoreProduct(p, query) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || String(a.p.name).localeCompare(String(b.p.name)))
    .slice(0, max.products)
    .map(({ p, score }) => ({
      key: `product:${p.id}`,
      kind: /** @type {const} */ ("product"),
      label: p.name,
      sub: [p.reference, p.brand].filter(Boolean).join(" · "),
      image: p.image ?? null,
      to: productPath(p),
      score,
    }));

  /** @type {SearchHint[]} */
  const brands = (index.brands ?? [])
    .map((b) => ({ b, score: scoreLabel(b.name, query) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max.brands)
    .map(({ b, score }) => ({
      key: `brand:${b.slug ?? b.id}`,
      kind: /** @type {const} */ ("brand"),
      label: b.name,
      sub: "",
      image: b.logoUrl ?? null,
      to: `/category?brand=${encodeURIComponent(b.name)}`,
      score,
    }));

  /** @type {SearchHint[]} */
  const categories = (index.categories ?? [])
    .map((c) => ({ c, score: scoreLabel(c.name, query) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max.categories)
    .map(({ c, score }) => ({
      key: `category:${c.slug}`,
      kind: /** @type {const} */ ("category"),
      label: c.name,
      sub: "",
      image: null,
      to: `/category?cat=${encodeURIComponent(c.slug)}`,
      score,
    }));

  // Produits d'abord (c'est ce que le visiteur cherche), sauf si une marque ou une catégorie est un libellé exact.
  const exactFirst = [...brands, ...categories].filter((h) => h.score >= 1000);
  const rest = [...brands, ...categories].filter((h) => h.score < 1000);
  return [...exactFirst, ...products, ...rest];
}

/**
 * Complétion affichée en gris derrière la saisie : le reste du libellé de la meilleure suggestion, quand celui-ci
 * commence bien par ce qui est écrit. Renvoie "" si rien ne peut être complété sans deviner.
 * @param {string} q @param {SearchHint[]} hints
 */
export function ghostCompletion(q, hints) {
  const typed = String(q ?? "");
  const best = hints[0];
  if (!best || !typed.trim()) return "";
  return fold(best.label).startsWith(fold(typed)) ? best.label.slice(typed.length) : "";
}

/** Découpe un libellé en morceaux pour surligner ce qui a été saisi. @param {string} label @param {string} q @returns {{text: string, hit: boolean}[]} */
export function highlight(label, q) {
  const text = String(label ?? "");
  const f = fold(text);
  const terms = [...new Set(words(q))].filter((t) => t.length >= 2).sort((a, b) => b.length - a.length);
  if (!terms.length) return [{ text, hit: false }];
  /** @type {boolean[]} */
  const marked = Array.from({ length: text.length }, () => false);
  for (const term of terms) {
    let from = 0;
    for (let i = f.indexOf(term, from); i !== -1; i = f.indexOf(term, from)) {
      for (let j = i; j < i + term.length; j++) marked[j] = true;
      from = i + term.length;
    }
  }
  /** @type {{text: string, hit: boolean}[]} */
  const out = [];
  for (let i = 0; i < text.length; i++) {
    const hit = marked[i];
    if (out.length && out[out.length - 1].hit === hit) out[out.length - 1].text += text[i];
    else out.push({ text: text[i], hit });
  }
  return out;
}
