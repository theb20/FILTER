import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/i18nContext.js";
import { fetchBestSellers, useAsync } from "../../lib/catalog.js";
import { bestSellerTabs } from "../../lib/storefront.js";
import MarketProductCard from "./MarketProductCard.jsx";

/**
 * « Nos meilleures ventes » : produits les plus demandés en devis (calcul de l'API), un onglet par rayon, numérotés
 * dans leur rayon. Rien n'est affiché tant qu'aucun devis ne porte sur un produit du catalogue.
 */
export default function BestSellers({ tree, store }) {
  const { t, lang } = useI18n();
  const items = useAsync(() => fetchBestSellers().catch(() => []), [lang]).data ?? [];
  const tabs = useMemo(() => bestSellerTabs(items, tree), [items, tree]);
  const [active, setActive] = useState("");
  if (tabs.length === 0) return null;
  const current = tabs.find((g) => g.slug === active) ?? tabs[0];

  return (
    <section aria-labelledby="best-title" className="bg-white py-4 sm:py-8">
      <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 id="best-title" className="text-h2 font-bold text-night">{t("store.bestTitle")}</h2>
          <Link to={`/category?cat=${encodeURIComponent(current.slug)}`} className="shrink-0 font-semibold text-night underline underline-offset-4 hover:text-link">{t("store.seeAll")}</Link>
        </div>
        <div role="tablist" aria-label={t("store.bestTabs")} className="flex gap-8 overflow-x-auto border-b border-mist [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((g) => {
            const on = g.slug === current.slug;
            return (
              <button
                key={g.slug}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setActive(g.slug)}
                className={`-mb-px shrink-0 whitespace-nowrap border-b-2 pb-3 text-base transition-colors sm:text-lg ${on ? "border-night font-bold text-night" : "border-transparent text-slate hover:text-night"}`}
              >
                {g.name}
              </button>
            );
          })}
        </div>
        <ul role="tabpanel" aria-label={current.name} className="mt-5 grid auto-cols-[minmax(200px,1fr)] grid-flow-col gap-4 overflow-x-auto pb-2 [scrollbar-width:none] sm:gap-6 lg:auto-cols-[calc((100%-6rem)/5)] [&::-webkit-scrollbar]:hidden">
          {current.products.slice(0, 10).map((p, i) => (
            <li key={p.id}>
              <MarketProductCard product={p} offer={store.byProduct.get(p.id)} rating={store.rating(p.id)} rank={i + 1} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
