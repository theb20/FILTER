import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Plus, Settings2, Sparkles } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { useNotify } from "../../configurations/notificationContext.js";
import { useAuth } from "../../store/authStore.js";
import { fetchProducts, useAsync } from "../../lib/catalog.js";
import { fetchShopCategories, saveShopCategories } from "../../lib/account.js";
import { preferredProducts } from "../../lib/storefront.js";
import MarketProductCard from "./MarketProductCard.jsx";

const CHIPS = 6; // pastilles visibles avant « Sélectionner plus »
const STEP = 10; // produits ajoutés par « Voir plus »

/**
 * « Nous vous recommandons » : le client choisit ses rayons préférés (enregistrés dans son compte) ; la grille
 * « Meilleures sélections » montre les produits de ces rayons, ou tout le catalogue sans préférence.
 */
export default function Recommendations({ tree, store }) {
  const { t, lang } = useI18n();
  const notify = useNotify();
  const status = useAuth((s) => s.status);
  const products = useAsync(() => fetchProducts().catch(() => []), [lang]).data ?? [];
  const [prefs, setPrefs] = useState(/** @type {string[]} */ ([]));
  const [expanded, setExpanded] = useState(false);
  const [shown, setShown] = useState(STEP);

  useEffect(() => {
    if (status !== "authenticated") return;
    let live = true;
    fetchShopCategories().then((c) => { if (live && c) setPrefs(c); });
    return () => { live = false; };
  }, [status]);

  const list = useMemo(() => preferredProducts(products, prefs), [products, prefs]);
  if (products.length === 0) return null;

  const toggle = async (slug) => {
    const next = prefs.includes(slug) ? prefs.filter((s) => s !== slug) : [...prefs, slug];
    setPrefs(next);
    setShown(STEP);
    if (status === "authenticated" && !(await saveShopCategories(next))) notify(t("store.recoSaveError"), "error");
  };

  const chips = expanded ? tree : tree.slice(0, CHIPS);
  const pill = "inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 text-[15px] font-medium transition-colors";

  return (
    <section aria-labelledby="reco-title" className="bg-white py-4 sm:py-8">
      <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <h2 id="reco-title" className="flex items-center gap-2 text-h2 font-bold text-night">
         
          {t("store.recoTitle")}
        </h2>
        <p className="mt-1 text-slate">
          {t("store.recoSubtitle")}
          {status !== "authenticated" && <> · <Link to="/sign" className="font-semibold text-night underline underline-offset-2">{t("store.recoSignIn")}</Link></>}
        </p>
        <ul className="mt-5 flex flex-wrap gap-3" aria-label={t("store.recoChips")}>
          {chips.map((c) => {
            const on = prefs.includes(c.slug);
            return (
              <li key={c.slug}>
                <button type="button" aria-pressed={on} onClick={() => toggle(c.slug)} className={`${pill} ${on ? "bg-night text-white" : "bg-[#f2f2f2] text-night hover:bg-[#e6e6e6]"}`}>
                  {on ? <Check size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
                  {c.name}
                </button>
              </li>
            );
          })}
          {tree.length > CHIPS && (
            <li>
              <button type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className={`${pill} border border-mist bg-white text-night hover:bg-[#f2f2f2]`}>
                {expanded ? t("store.recoLess") : t("store.recoMore")}
                <Settings2 size={17} aria-hidden="true" />
              </button>
            </li>
          )}
        </ul>

        <h3 className="mt-8 text-xl font-bold text-night">{t("store.recoPicks")}</h3>
        {list.length === 0 ? (
          <p className="mt-4 text-slate">{t("store.recoEmpty")}</p>
        ) : (
          <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 md:grid-cols-3 lg:grid-cols-5">
            {list.slice(0, shown).map((p) => (
              <li key={p.id}>
                <MarketProductCard product={p} offer={store.byProduct.get(p.id)} rating={store.rating(p.id)} showBrand />
              </li>
            ))}
          </ul>
        )}
        {list.length > shown && (
          <div className="mt-10 flex justify-center">
            <button type="button" onClick={() => setShown((n) => n + STEP)} className="min-h-[48px] rounded-[6px] bg-night px-14 text-lg font-semibold text-white transition-colors hover:bg-black">
              {t("store.loadMore")}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
