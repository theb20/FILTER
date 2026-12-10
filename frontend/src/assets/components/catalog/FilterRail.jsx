import { useMemo, useState } from "react";
import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { panel } from "./ui.js";

const BRANDS_SHOWN = 10; // marques listées avant « Voir plus »

// Case à cocher d'une facette, avec le nombre de produits qu'elle laisserait. À zéro et non cochée, elle est désactivée.
function Facet({ checked, count, onChange, children }) {
  const empty = count === 0 && !checked;
  return (
    <label className={`flex items-center gap-2 py-[5px] text-[14px] ${empty ? "cursor-not-allowed text-gray-400" : "cursor-pointer text-gray-800 hover:text-night"}`}>
      <input type="checkbox" checked={checked} disabled={empty} onChange={onChange} className="h-[15px] w-[15px] shrink-0 accent-teal disabled:opacity-50" />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {count !== undefined && <span className="shrink-0 text-[12px] text-gray-500">{count}</span>}
    </label>
  );
}

// Groupe pliable : ouvert par défaut, l'état est mémorisé par le navigateur le temps de la visite.
function Group({ title, children, defaultOpen = true }) {
  return (
    <details open={defaultOpen} className="group border-t border-gray-200 py-3 first:border-t-0 first:pt-0">
      <summary className="flex cursor-pointer list-none items-center justify-between text-[14px] font-bold text-night">
        {title}
        <ChevronDown size={16} className="text-gray-400 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-1.5">{children}</div>
    </details>
  );
}

/**
 * Colonne de filtres du catalogue. Les compteurs viennent des produits réellement publiés ; aucune valeur n'est ajoutée
 * quand une donnée manque (une marque sans produit n'apparaît pas).
 */
export default function FilterRail({
  categories, brands, sectors,
  cats, selectedBrands, selectedSectors, inStockOnly,
  catCounts, brandCounts, stockCount,
  onToggleCat, onToggleBrand, onToggleSector, onToggleStock, onClear,
  activeChips, inDrawer = false,
}) {
  const { t } = useI18n();
  const [brandQuery, setBrandQuery] = useState("");
  const [allBrands, setAllBrands] = useState(false);

  const visibleBrands = useMemo(() => {
    const q = brandQuery.trim().toLowerCase();
    const list = q ? brands.filter((b) => b.toLowerCase().includes(q)) : brands;
    return allBrands || q ? list : list.slice(0, BRANDS_SHOWN);
  }, [brands, brandQuery, allBrands]);
  const hiddenBrands = brands.length - visibleBrands.length;

  return (
    <aside data-guide="catalog-filters" className={`${panel} h-fit p-4 lg:sticky lg:top-[166px]`} aria-label={t("list.filters")}>
      {/* Dans le tiroir, l'en-tête du tiroir porte déjà le titre : seul « Tout effacer » reste utile ici. */}
      <div className={`flex items-center gap-2 border-b border-gray-200 pb-2.5 ${inDrawer ? "justify-end" : "justify-between"}`}>
        {!inDrawer && (
          <h2 className="flex items-center gap-2 text-[16px] font-bold text-night">
            <SlidersHorizontal size={16} aria-hidden="true" /> {t("list.filters")}
          </h2>
        )}
        {activeChips.length > 0
          ? <button type="button" onClick={onClear} className="text-[12.5px] font-medium text-link hover:underline">{t("list.clearAll")}</button>
          : inDrawer && <span className="text-[12.5px] text-gray-400">{t("list.noFilter")}</span>}
      </div>

      {activeChips.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 py-2.5" aria-label={t("list.activeFilters")}>
          {activeChips.map((c) => (
            <li key={`${c.kind}:${c.value}`}>
              <button type="button" onClick={c.onRemove}
                className="inline-flex max-w-[180px] items-center gap-1 rounded-full bg-night px-2.5 py-1 text-[12px] font-medium text-white hover:bg-navy">
                <span className="truncate">{c.label}</span>
                <X size={12} aria-hidden="true" />
                <span className="sr-only">{t("list.removeFilter", { name: c.label })}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className={activeChips.length > 0 ? "" : "pt-2.5"}>
        <Group title={t("list.availability")}>
          <Facet checked={inStockOnly} count={stockCount} onChange={onToggleStock}>{t("list.inStockOnly")}</Facet>
        </Group>

        {categories.length > 0 && (
          <Group title={t("list.category")}>
            <ul>
              {categories.map((c) => (
                <li key={c.slug} style={{ paddingLeft: `${c.depth * 12}px` }}>
                  <Facet checked={cats.includes(c.slug)} count={catCounts[c.slug] ?? 0} onChange={() => onToggleCat(c.slug)}>{c.name}</Facet>
                </li>
              ))}
            </ul>
          </Group>
        )}

        {brands.length > 0 && (
          <Group title={t("list.brand")}>
            {brands.length > BRANDS_SHOWN && (
              <div className="relative mb-1.5">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                <input type="search" value={brandQuery} onChange={(e) => setBrandQuery(e.target.value)} aria-label={t("list.searchBrand")} placeholder={t("list.searchBrand")}
                  className="w-full rounded-[6px] border border-gray-300 py-1.5 pl-8 pr-2 text-[13px] outline-none focus:border-night" />
              </div>
            )}
            <ul>
              {visibleBrands.map((b) => (
                <li key={b}><Facet checked={selectedBrands.includes(b)} count={brandCounts[b] ?? 0} onChange={() => onToggleBrand(b)}>{b}</Facet></li>
              ))}
            </ul>
            {visibleBrands.length === 0 && <p className="py-1 text-[13px] text-gray-500">{t("list.noBrandMatch")}</p>}
            {!brandQuery && hiddenBrands > 0 && (
              <button type="button" onClick={() => setAllBrands(true)} className="mt-1 text-[12.5px] font-medium text-link hover:underline">
                {t("list.showMore", { n: hiddenBrands })}
              </button>
            )}
            {!brandQuery && allBrands && brands.length > BRANDS_SHOWN && (
              <button type="button" onClick={() => setAllBrands(false)} className="mt-1 text-[12.5px] font-medium text-link hover:underline">{t("list.showLess")}</button>
            )}
          </Group>
        )}

        {sectors.length > 0 && (
          <Group title={t("list.sector")} defaultOpen={false}>
            <ul data-guide="catalog-sectors">
              {sectors.map((s) => (
                <li key={s.id}><Facet checked={selectedSectors.includes(s.slug)} onChange={() => onToggleSector(s.slug)}>{s.name}</Facet></li>
              ))}
            </ul>
          </Group>
        )}
      </div>
    </aside>
  );
}
