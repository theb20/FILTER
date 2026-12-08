import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Globe, Headphones, PackageSearch, ShieldCheck, Truck, X } from "lucide-react";
import { fetchCategories, fetchProductIdsBySector, fetchProducts, fetchSectors, flattenCategories, rememberWebResults, searchWeb, useAsync } from "../lib/catalog.js";
import { facetCounts, filterProducts, inStockCount, isSort, paginate, sortProducts } from "../lib/catalogFilters.js";
import { useAuth } from "../store/authStore.js";
import { useSeo } from "../lib/seo.js";
import WebResultCard from "../components/WebResultCard.jsx";
import { useI18n } from "../i18n/i18nContext.js";
import ProductCard from "../components/ProductCard.jsx";
import FilterRail from "../components/catalog/FilterRail.jsx";
import CatalogToolbar from "../components/catalog/CatalogToolbar.jsx";
import Pagination from "../components/catalog/Pagination.jsx";
import { btnOutline, panel } from "../components/catalog/ui.js";

const PER_PAGE = 24;
// Repères de confiance du bandeau : mêmes textes que le bandeau de réassurance de la fiche produit.
const TRUST = [
  { key: "ship", Icon: Truck },
  { key: "pay", Icon: ShieldCheck },
  { key: "support", Icon: Headphones },
];

export default function Category() {
  const { t, lang, locale } = useI18n();
  const [params] = useSearchParams();
  const rawQ = (params.get("q") || "").trim();
  const catParam = params.get("cat");
  const brandParam = params.get("brand");
  const sectorParam = params.get("sector");

  const [cats, setCats] = useState(catParam ? [catParam] : []);
  const [brands, setBrands] = useState(brandParam ? [brandParam] : []);
  const [sectors, setSectors] = useState(sectorParam ? [sectorParam] : []);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState("relevance");
  const [view, setView] = useState("grid");
  const [page, setPage] = useState(1);
  const [drawer, setDrawer] = useState(false); // filtres en tiroir, sur petit écran
  const top = useRef(null);

  // Recherche web : jamais automatique (chaque appel est facturé), toujours déclenchée par le visiteur.
  const accessToken = useAuth((a) => a.accessToken);
  const [web, setWeb] = useState(null); // null : jamais demandée
  const [webState, setWebState] = useState("idle"); // idle | loading | done | error | limit
  useEffect(() => { setWeb(null); setWebState("idle"); }, [rawQ]);
  const runWebSearch = async () => {
    setWebState("loading");
    const res = await searchWeb(rawQ, accessToken);
    if (res.ok) { setWeb(res.data); setWebState("done"); rememberWebResults(rawQ, res.data.hits ?? []); return; }
    setWeb(null);
    setWebState(res.status === 429 ? "limit" : "error");
  };

  // Les paramètres de l'URL pilotent les cases cochées (liens depuis l'accueil, les marques, le fil d'Ariane).
  useEffect(() => { setCats(catParam ? [catParam] : []); }, [catParam]);
  useEffect(() => { setBrands(brandParam ? [brandParam] : []); }, [brandParam]);
  useEffect(() => { setSectors(sectorParam ? [sectorParam] : []); }, [sectorParam]);

  const productsState = useAsync(fetchProducts, [lang]);
  const catsState = useAsync(async () => flattenCategories(await fetchCategories()), [lang]);
  const sectorsState = useAsync(() => fetchSectors().catch(() => []), [lang]);
  const ALL_SECTORS = sectorsState.data ?? [];
  // Produits des secteurs cochés (union), demandés à l'API par secteur.
  const sectorKey = sectors.join(",");
  const sectorIds = useAsync(async () => {
    if (!sectors.length) return null;
    const known = (await fetchSectors().catch(() => [])).filter((x) => sectors.includes(x.slug));
    const sets = await Promise.all(known.map((x) => fetchProductIdsBySector(x.id)));
    return new Set(sets.flatMap((x) => [...x]));
  }, [sectorKey, lang]);
  const PRODUCTS = productsState.data ?? [];
  const CATEGORIES = catsState.data ?? [];
  const allBrands = useMemo(() => [...new Set(PRODUCTS.map((p) => p.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b, locale)), [PRODUCTS, locale]);

  const filters = useMemo(() => ({ q: rawQ, cats, brands, sectorIds: sectorIds.data, inStockOnly }), [rawQ, cats, brands, sectorIds.data, inStockOnly]);
  const results = useMemo(() => sortProducts(filterProducts(PRODUCTS, filters), sort, locale), [PRODUCTS, filters, sort, locale]);
  const catCounts = useMemo(() => facetCounts(PRODUCTS, filters, "cats"), [PRODUCTS, filters]);
  const brandCounts = useMemo(() => facetCounts(PRODUCTS, filters, "brands"), [PRODUCTS, filters]);
  const stockCount = useMemo(() => inStockCount(PRODUCTS, filters), [PRODUCTS, filters]);
  const pageData = paginate(results, page, PER_PAGE);

  // Un changement de filtre, de tri ou de recherche ramène à la première page.
  useEffect(() => { setPage(1); }, [rawQ, cats, brands, sectorKey, inStockOnly, sort]);

  const toggle = (list, setList, v) => setList(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const clearAll = () => { setCats([]); setBrands([]); setSectors([]); setInStockOnly(false); };
  const goPage = (n) => { setPage(n); top.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };

  const catName = (slug) => CATEGORIES.find((c) => c.slug === slug)?.name ?? slug;
  const sectorName = (slug) => ALL_SECTORS.find((s) => s.slug === slug)?.name ?? slug;
  const activeChips = [
    ...cats.map((v) => ({ kind: "cat", value: v, label: catName(v), onRemove: () => toggle(cats, setCats, v) })),
    ...brands.map((v) => ({ kind: "brand", value: v, label: v, onRemove: () => toggle(brands, setBrands, v) })),
    ...sectors.map((v) => ({ kind: "sector", value: v, label: sectorName(v), onRemove: () => toggle(sectors, setSectors, v) })),
    ...(inStockOnly ? [{ kind: "stock", value: "in", label: t("list.inStockOnly"), onRemove: () => setInStockOnly(false) }] : []),
  ];

  // Référencement : « tous les produits » et les pages d'entrée à UN seul filtre d'URL (catégorie, marque ou secteur,
  // liées depuis le menu, l'accueil et le pied de page) sont indexées sous leur propre adresse. Une recherche libre ou
  // une combinaison de filtres ne l'est pas (contenu quasi dupliqué, nombre infini d'adresses).
  const only = [catParam && "cat", brandParam && "brand", sectorParam && "sector"].filter(Boolean);
  const onlyValue = only[0] === "cat" ? catParam : only[0] === "brand" ? brandParam : sectorParam;
  const landingName = rawQ || only.length !== 1 ? "" : only[0] === "cat" ? catName(catParam) : only[0] === "brand" ? brandParam : sectorName(sectorParam);
  useSeo(landingName
    ? { title: t("meta.page", { title: landingName }), description: t(`meta.${only[0]}Desc`, { name: landingName }), path: `/category?${only[0]}=${encodeURIComponent(onlyValue)}` }
    : { title: rawQ ? t("meta.page", { title: t("list.resultsFor", { q: rawQ }) }) : t("meta.products"), description: t("meta.productsDesc"), path: "/category", noindex: Boolean(rawQ) || only.length > 1 });

  const loading = productsState.status === "loading" || (sectors.length > 0 && sectorIds.status === "loading");
  const makeRail = (inDrawer) => (
    <FilterRail
      inDrawer={inDrawer}
      categories={CATEGORIES} brands={allBrands} sectors={ALL_SECTORS}
      cats={cats} selectedBrands={brands} selectedSectors={sectors} inStockOnly={inStockOnly}
      catCounts={catCounts} brandCounts={brandCounts} stockCount={stockCount}
      onToggleCat={(v) => toggle(cats, setCats, v)}
      onToggleBrand={(v) => toggle(brands, setBrands, v)}
      onToggleSector={(v) => toggle(sectors, setSectors, v)}
      onToggleStock={() => setInStockOnly((v) => !v)}
      onClear={clearAll}
      activeChips={activeChips}
    />
  );

  return (
    <div className="mx-2.5 mt-2.5 space-y-2.5 pb-2.5">
      {/* Fil d'Ariane et titre */}
      <div ref={top} className={`${panel} px-5 py-3`}>
        <nav aria-label={t("prod.breadcrumb")}>
          <ol className="flex flex-wrap items-center gap-1.5 text-[13px] text-gray-600">
            <li><Link to="/" className="hover:text-link hover:underline">{t("nav.home")}</Link></li>
            <li aria-hidden="true">›</li>
            <li className="font-medium text-night" aria-current={cats.length === 0 ? "page" : undefined}>
              {cats.length === 0 ? t("list.title") : <Link to="/category" className="hover:text-link hover:underline">{t("list.title")}</Link>}
            </li>
            {cats.length === 1 && (<><li aria-hidden="true">›</li><li className="font-medium text-night" aria-current="page">{catName(cats[0])}</li></>)}
          </ol>
        </nav>
        <h1 className="mt-1.5 text-[26px] font-bold leading-tight text-night sm:text-[30px]">
          {rawQ ? t("list.resultsFor", { q: rawQ }) : landingName || (cats.length === 1 ? catName(cats[0]) : t("list.title"))}
        </h1>
        <p className="mt-0.5 text-[13.5px] text-gray-600">{t(results.length === 1 ? "list.count.one" : "list.count.other", { n: results.length })}</p>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 border-t border-gray-100 pt-2.5">
          {TRUST.map(({ key, Icon }) => (
            <li key={key} className="flex items-center gap-1.5 text-[12.5px] text-gray-700">
              <Icon size={14} className="shrink-0 text-teal" aria-hidden="true" /> {t(`reassure.${key}.title`)}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-2.5 lg:grid-cols-[250px_minmax(0,1fr)]">
        {/* Filtres : colonne fixe sur grand écran, tiroir sur petit écran */}
        <div className="hidden lg:block">{makeRail(false)}</div>
        {drawer && (
          <div className="fixed inset-0 z-[1100] lg:hidden" role="dialog" aria-modal="true" aria-label={t("list.filters")}>
            <button type="button" aria-label={t("list.closeFilters")} onClick={() => setDrawer(false)} className="absolute inset-0 bg-night/60" />
            <div className="absolute inset-y-0 left-0 flex w-[86%] max-w-[330px] flex-col bg-page shadow-xl">
              <div className="flex items-center justify-between border-b border-gray-200 bg-white px-3 py-2.5">
                <p className="text-[15px] font-bold text-night">{t("list.filters")}</p>
                <button type="button" onClick={() => setDrawer(false)} aria-label={t("list.closeFilters")}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100">
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-2.5">{makeRail(true)}</div>
              <div className="border-t border-gray-200 bg-white p-2.5">
                <button type="button" onClick={() => setDrawer(false)} className="w-full rounded-[4px] bg-action px-4 py-3 font-bold text-black hover:bg-action-dark">
                  {t("list.seeResults", { n: results.length })}
                </button>
              </div>
            </div>
          </div>
        )}

        <section aria-labelledby="results-title" className="min-w-0 space-y-2.5">
          <h2 id="results-title" className="sr-only">{t("list.title")}</h2>

          <CatalogToolbar
            from={pageData.from} to={pageData.to} total={results.length}
            sort={sort} onSort={(v) => setSort(isSort(v) ? v : "relevance")}
            view={view} onView={setView}
            onOpenFilters={() => setDrawer(true)} activeCount={activeChips.length}
          />

          {loading && (
            <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className={`${panel} p-4`} role={i === 0 ? "status" : undefined}>
                  {i === 0 && <span className="sr-only">{t("data.loading")}</span>}
                  <div className="h-36 animate-pulse rounded-[6px] bg-gray-100" />
                  <div className="mt-3 h-4 w-3/4 animate-pulse rounded bg-gray-100" />
                  <div className="mt-2 h-4 w-1/2 animate-pulse rounded bg-gray-100" />
                  <div className="mt-4 h-8 w-1/3 animate-pulse rounded bg-gray-100" />
                </li>
              ))}
            </ul>
          )}

          {productsState.status === "error" && (
            <p role="alert" className={`${panel} p-10 text-center text-gray-700`}>{t("data.error")}</p>
          )}

          {!loading && productsState.status === "ready" && results.length === 0 && (
            <div className={`${panel} p-10 text-center`}>
              <PackageSearch size={36} className="mx-auto text-gray-300" aria-hidden="true" />
              <p className="mt-3 text-[17px] font-semibold text-night">{t("list.none")}</p>
              {activeChips.length > 0 && (
                <>
                  <p className="mt-1 text-[14px] text-gray-600">{t("list.noneHint")}</p>
                  <button type="button" onClick={clearAll} className={`${btnOutline} mt-4`}>{t("list.clearAll")}</button>
                </>
              )}
            </div>
          )}

          {!loading && pageData.items.length > 0 && (
            <ul data-guide="catalog-list" className={view === "grid" ? "grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3" : "space-y-2.5"}>
              {pageData.items.map((p) => (
                view === "grid"
                  ? <li key={p.id}><ProductCard product={p} variant="tile" /></li>
                  : <ProductCard key={p.id} product={p} />
              ))}
            </ul>
          )}

          {!loading && <Pagination page={pageData.page} pages={pageData.pages} onPage={goPage} />}

          {rawQ && (
            <section data-guide="web-search" className={`${panel} p-5`} aria-labelledby="web-title">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="web-title" className="flex items-center gap-2 text-[19px] font-semibold text-night"><Globe size={19} aria-hidden="true" /> {t("web.title")}</h2>
                  <p className="mt-1 text-[13.5px] text-gray-600">{results.length === 0 ? t("web.hintEmpty") : t("web.hint")}</p>
                </div>
                {webState !== "done" && (
                  <button type="button" onClick={runWebSearch} disabled={webState === "loading"}
                    className="rounded-[4px] bg-night px-5 py-2.5 text-[14px] font-bold text-white transition-colors hover:bg-navy disabled:opacity-60">
                    {webState === "loading" ? t("web.searching") : t("web.action")}
                  </button>
                )}
              </div>

              {webState === "limit" && <p role="status" className="mt-4 rounded-[6px] bg-info px-3 py-2 text-sm text-amber-900">{t("web.limit")}</p>}
              {webState === "error" && <p role="alert" className="mt-4 rounded-[6px] bg-red-50 px-3 py-2 text-sm text-red-800">{t("web.error")}</p>}
              {webState === "done" && web && (
                <div className="mt-4">
                  {web.status !== "ok" && <p role="status" className="rounded-[6px] bg-info px-3 py-2 text-sm text-amber-900">{t(web.status === "budget" ? "web.budget" : "web.unavailable")}</p>}
                  {web.status === "ok" && web.hits.length === 0 && <p className="text-gray-700">{t("web.none")}</p>}
                  {web.status === "ok" && web.hits.length > 0 && (
                    <>
                      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {web.hits.map((h, i) => <li key={i}><WebResultCard hit={h} /></li>)}
                      </ul>
                      <p className="mt-3 text-xs text-gray-500">{t("web.source", { name: web.source })} · {t("web.remaining", { n: web.remaining })}</p>
                    </>
                  )}
                </div>
              )}
            </section>
          )}
        </section>
      </div>
    </div>
  );
}
