import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, FileText, Plus, Star } from "lucide-react";
import { useCartStore } from "../../store/cartStore.js";
import { useNotify } from "../../configurations/notificationContext.js";
import { useI18n } from "../../i18n/i18nContext.js";
import { flyToCart } from "../../animation/gsapSetup.js";
import { productPath } from "../../lib/seo.js";
import { discountPercent } from "../../lib/storefront.js";
import { SaveButton, Thumb } from "./StoreProductCard.jsx";

/** Bouton rond « + » : ajoute au panier ; un produit sur devis mène au formulaire de devis. */
function PlusButton({ product }) {
  const { t } = useI18n();
  const notify = useNotify();
  const addItem = useCartStore((s) => s.addItem);
  const [done, setDone] = useState(false);
  const round = "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#f2f2f2] text-night transition-colors hover:bg-night hover:text-white";
  if (product.availability === "out_of_stock") {
    return (
      <button
        type="button"
        disabled
        aria-label={t("cart.stock.out")}
        title={t("cart.stock.out")}
        className={`${round} cursor-not-allowed opacity-60`}
      >
        <Plus size={22} strokeWidth={2.2} aria-hidden="true" />
      </button>
    );
  }
  if (product.onQuote) {
    return (
      <Link to="/quote" aria-label={t("price.askQuote")} title={t("price.askQuote")} className={round}>
        <FileText size={19} aria-hidden="true" />
      </Link>
    );
  }
  const add = (e) => {
    flyToCart(e.currentTarget);
    addItem(product, 1);
    notify(t("cart.added", { name: product.name }), "success");
    setDone(true);
    setTimeout(() => setDone(false), 1200);
  };
  return (
    <button type="button" onClick={add} aria-label={t("store.addAria", { name: product.name })} title={t("list.addToCart")} className={`${round} ${done ? "bg-trust text-white" : ""}`}>
      {done ? <Check size={20} aria-hidden="true" /> : <Plus size={22} strokeWidth={2.2} aria-hidden="true" />}
    </button>
  );
}

/**
 * Carte produit « place de marché » (meilleures ventes, recommandations) : grande photo sur fond gris, rang éventuel,
 * cœur, marque, nom sur deux lignes, note et prix. Le prix de référence barré et la remise viennent d'une offre en cours
 * (backoffice) ; la note, des avis publiés. Rien n'est affiché sans donnée.
 */
export default function MarketProductCard({ product: p, offer, rating, rank, showBrand = false }) {
  const { t, formatPrice } = useI18n();
  const compareAt = offer?.compareAtPrice ?? null;
  const pct = discountPercent(p.price, compareAt, p.onQuote);
  return (
    <article className="group flex h-full flex-col">
      <div className="relative">
        <Link to={productPath(p)} tabIndex={-1} aria-hidden="true" className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-[10px] bg-[#f2f2f2]">
          <Thumb product={p} className="h-[78%] w-[78%] mix-blend-multiply transition-transform duration-300 group-hover:scale-105" />
        </Link>
        {rank && (
          <span className="absolute left-0 top-0 grid h-10 min-w-10 place-items-center rounded-br-[10px] rounded-tl-[10px] bg-[#e6e6e6] px-2 text-lg font-semibold text-night" aria-label={t("store.rank", { n: rank })}>
            {rank}
          </span>
        )}
        <div className="absolute right-2 top-2"><SaveButton product={p} /></div>
      </div>
      <div className="flex flex-1 flex-col px-1 pt-3">
        {showBrand && p.brand && <p className="text-[15px] font-bold uppercase text-night">{p.brand}</p>}
        <h3 className="line-clamp-2 text-[15px] leading-snug text-night">
          <Link to={productPath(p)} className="hover:underline">{p.name}</Link>
        </h3>
        {rating && (
          <p className="mt-1 flex items-center gap-1 text-[13px] text-night">
            <Star size={13} className="fill-night" aria-hidden="true" />
            <span>{rating.average.toFixed(1)}</span>
            <span className="text-slate">· {t("store.reviews", { n: rating.count })}</span>
          </p>
        )}
        <div className="mt-auto flex items-end justify-between gap-2 pt-3">
          <div className="min-w-0">
            {p.onQuote ? (
              <p className="text-lg font-bold text-night">{t("price.onQuote")}</p>
            ) : (
              <>
                <p className={`text-lg font-bold ${pct ? "text-brand-red" : "text-night"}`}>{formatPrice(p.price)}</p>
                {pct && (
                  <p className="text-[13px] text-night">
                    {t("store.advised")} <span className="line-through">{formatPrice(compareAt)}</span> {t("store.off", { n: pct })}
                  </p>
                )}
              </>
            )}
          </div>
          <PlusButton product={p} />
        </div>
      </div>
    </article>
  );
}
