// @ts-check
// Référencement : titre, description, URL canonique, directive robots et aperçus de partage (Open Graph, Twitter)
// de chaque page. Le pré-rendu au build (scripts/prerender.mjs) fige ces balises dans le HTML des pages publiques ;
// dans le navigateur, ce module les tient à jour à chaque navigation.
import { useEffect } from "react";

/** Domaine public DÉFINITIF (décision du 7 déc. 2026). Les URL canoniques et le sitemap pointent toujours ici, même
 * quand le site est servi par une autre adresse (*.web.app, *.firebaseapp.com, local) : pas de contenu dupliqué. */
export const SITE_URL = (import.meta.env.VITE_SITE_URL || "https://expertises-services-holding.com").replace(/\/+$/, "");
export const DEFAULT_IMAGE = "/img/logo/web-app-manifest-512x512.png";

/** Adresse absolue sur le domaine public. @param {string} path */
export const absoluteUrl = (path) => (/^https?:\/\//.test(path) ? path : `${SITE_URL}${path.startsWith("/") ? "" : "/"}${path}`);

/** @param {string} selector @param {() => HTMLElement} create */
function ensure(selector, create) {
  let el = /** @type {HTMLElement | null} */ (document.head.querySelector(selector));
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  return el;
}
/** @param {"name" | "property"} attr @param {string} key @param {string} value */
function setMeta(attr, key, value) {
  ensure(`meta[${attr}="${key}"]`, () => {
    const m = document.createElement("meta");
    m.setAttribute(attr, key);
    return m;
  }).setAttribute("content", value);
}
/** @param {string} href */
function setCanonical(href) {
  const link = ensure('link[rel="canonical"]', () => {
    const l = document.createElement("link");
    l.setAttribute("rel", "canonical");
    return l;
  });
  link.setAttribute("href", href);
}
function removeCanonical() {
  document.head.querySelector('link[rel="canonical"]')?.remove();
}

/**
 * Balises de la page courante.
 * - `path` : chemin canonique (sans domaine). Absent = page non indexable (pas de canonique).
 * - `noindex` : page privée ou utilitaire (compte, panier, connexion, recherche, 404) : `noindex, follow`.
 * - `shareTitle` : titre de l'aperçu de partage (WhatsApp, Facebook…) quand il diffère du titre de l'onglet.
 * - `price` : prix affiché dans l'aperçu (balises product:price, lues par Facebook et WhatsApp).
 * @param {{ title: string, description?: string, path?: string | null, noindex?: boolean, image?: string | null, type?: string, shareTitle?: string | null, imageAlt?: string | null, price?: { amount: number, currency: string } | null }} m
 */
export function useSeo({ title, description = "", path = null, noindex = false, image = null, type = "website", shareTitle = null, imageAlt = null, price = null }) {
  useEffect(() => {
    if (!title) return;
    document.title = title;
    setMeta("name", "description", description);
    setMeta("name", "robots", noindex ? "noindex, follow" : "index, follow");
    if (path && !noindex) setCanonical(absoluteUrl(path));
    else removeCanonical();
    const img = absoluteUrl(image || DEFAULT_IMAGE);
    setMeta("property", "og:title", shareTitle || title);
    setMeta("property", "og:site_name", "Expertises Services Holding");
    setMeta("property", "og:description", description);
    setMeta("property", "og:type", type);
    setMeta("property", "og:url", absoluteUrl(path ?? (typeof window !== "undefined" ? window.location.pathname : "/")));
    setMeta("property", "og:image", img);
    setMeta("property", "og:image:alt", imageAlt || shareTitle || title);
    if (price && price.amount > 0) {
      setMeta("property", "product:price:amount", String(price.amount));
      setMeta("property", "product:price:currency", price.currency);
    } else {
      document.head.querySelectorAll('meta[property^="product:price"]').forEach((n) => n.remove());
    }
    setMeta("name", "twitter:card", "summary_large_image");
    setMeta("name", "twitter:title", shareTitle || title);
    setMeta("name", "twitter:description", description);
    setMeta("name", "twitter:image", img);
  }, [title, description, path, noindex, image, type, shareTitle, imageAlt, price?.amount, price?.currency]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Page privée ou utilitaire : ni indexée, ni canonique (les liens restent suivis). @param {string} title */
export const usePrivatePage = (title) => useSeo({ title, noindex: true });

/** Description à partir d'un texte Markdown : premier contenu, sans balisage, ~160 caractères sur un mot entier.
 * @param {string | null | undefined} md @param {number} [max] */
export function textExcerpt(md, max = 160) {
  const plain = String(md ?? "")
    .replace(/^#{1,6}\s.*$/gm, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, " ")
    .replace(/[*_`>#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 30))}…`;
}

/** Adresse publique d'une fiche produit. @param {{ slug?: string, id: string }} p */
export const productPath = (p) => (p.slug ? `/produit/${encodeURIComponent(p.slug)}` : `/card?id=${encodeURIComponent(p.id)}`);
