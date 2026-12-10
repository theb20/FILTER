import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/i18nContext.js";
import { fetchLatest, fetchProducts, flattenCategories, useAsync } from "../../lib/catalog.js";
import { productsInCategory } from "../../lib/storefront.js";
import { ProductGrid } from "./StoreProductCard.jsx";

/** Titre de bloc à gauche, lien « Voir tout » à droite. */
export function SectionTitle({ id, title, to }) {
  const { t } = useI18n();
  return (
    <div className="mb-4 flex items-center justify-between gap-4">
      <h2 id={id} className="text-[17px] font-semibold text-night">{title}</h2>
      {to && <Link to={to} className="shrink-0 text-small font-semibold text-link hover:underline">{t("nav.seeAll")} <span aria-hidden="true">→</span></Link>}
    </div>
  );
}

/** Nouveautés : les quatre derniers produits publiés. */
export function LatestGrid({ store }) {
  const { t, lang } = useI18n();
  const list = (useAsync(() => fetchLatest().catch(() => []), [lang]).data ?? []).slice(0, 4);
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="latest-title">
      <SectionTitle id="latest-title" title={t("latest.title")} to="/category" />
      <ProductGrid products={list} store={store} cols="grid-cols-2 lg:grid-cols-4" />
    </section>
  );
}

/** Rayon mis en avant (réglages de l'accueil) : cinq produits de la catégorie et de ses sous-catégories. */
export function SpotlightSection({ slug, tree, store }) {
  const { lang } = useI18n();
  const all = useAsync(() => (slug ? fetchProducts().catch(() => []) : Promise.resolve([])), [lang, slug]).data ?? [];
  const cat = flattenCategories(tree).find((c) => c.slug === slug);
  const list = productsInCategory(all, slug).slice(0, 5);
  if (!slug || !cat || list.length === 0) return null;
  return (
    <section aria-labelledby="spotlight-title">
      <SectionTitle id="spotlight-title" title={cat.name} to={`/category?cat=${slug}`} />
      <ProductGrid products={list} store={store} cols="grid-cols-2 md:grid-cols-3 lg:grid-cols-5" />
    </section>
  );
}
