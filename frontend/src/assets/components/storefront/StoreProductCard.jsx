import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, FileText, Heart, ShoppingCart } from "lucide-react";
import LineArt from "../LineArt.jsx";
import Stars from "../Stars.jsx";
import { useCartStore } from "../../store/cartStore.js";
import { useNotify } from "../../configurations/notificationContext.js";
import { useI18n } from "../../i18n/i18nContext.js";
import { flyToCart } from "../../animation/gsapSetup.js";
import { productPath } from "../../lib/seo.js";
import { discountPercent } from "../../lib/storefront.js";

/** Pastille « −17 % », calculée depuis le prix de référence saisi dans l'offre. */
export function DiscountBadge({ pct }) {
  const { t } = useI18n();
  if (!pct) return null;
  return <span className="rounded-full bg-brand-red px-2 py-0.5 text-[11px] font-bold text-white">{t("store.discount", { n: pct })}</span>;
}

/** Cœur « garder de côté » : même liste que dans le panier (Enregistrés pour plus tard). */
export function SaveButton({ product }) {
  const { t } = useI18n();
  const saved = useCartStore((s) => s.saved.some((i) => i.id === product.id));
  const toggle = useCartStore((s) => s.toggleSavedProduct);
  return (
    <button
      type="button"
      onClick={() => toggle(product)}
      aria-pressed={saved}
      aria-label={saved ? t("pd.unsave") : t("pd.save")}
      title={saved ? t("pd.unsave") : t("pd.save")}
      className="grid h-8 w-8 place-items-center rounded-full bg-white/90 transition-transform active:scale-90"
    >
      <Heart size={17} aria-hidden="true" className={`transition-colors ${saved ? "fill-brand-red text-brand-red" : "text-slate hover:text-brand-red"}`} />
    </button>
  );
}

/** Bouton panier rond ; un produit sur devis mène au formulaire de devis. */
export function CartButton({ product }) {
  const { t } = useI18n();
  const notify = useNotify();
  const addItem = useCartStore((s) => s.addItem);
  const [done, setDone] = useState(false);
  if (product.availability === "out_of_stock") {
    return (
      <button
        type="button"
        disabled
        aria-label={t("cart.stock.out")}
        title={t("cart.stock.out")}
        className="grid h-9 w-9 shrink-0 cursor-not-allowed place-items-center rounded-full text-slate opacity-60"
      >
        <ShoppingCart size={18} aria-hidden="true" />
      </button>
    );
  }
  if (product.onQuote) {
    return (
      <Link to="/quote" aria-label={t("price.askQuote")} title={t("price.askQuote")} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-link transition-colors hover:bg-info">
        <FileText size={18} aria-hidden="true" />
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
    <button
      type="button"
      onClick={add}
      aria-label={t("store.addAria", { name: product.name })}
      title={t("list.addToCart")}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors ${done ? "bg-trust text-white" : "text-trust hover:bg-trust/10"}`}
    >
      {done ? <Check size={18} aria-hidden="true" /> : <ShoppingCart size={18} aria-hidden="true" />}
    </button>
  );
}

/** Prix courant (rouge s'il est remisé) et prix de référence barré. */
export function PriceBlock({ product, compareAt, align = "start" }) {
  const { t, formatPrice } = useI18n();
  if (product.onQuote) return <p className="text-[18px] font-bold text-night">{t("price.onQuote")}</p>;
  const pct = discountPercent(product.price, compareAt);
  return (
    <div className={align === "center" ? "text-center" : ""}>
      {pct && <p className="text-[12px] text-slate line-through"><span className="sr-only">{t("store.was")} </span>{formatPrice(compareAt)}</p>}
      <p className={`text-[19px] font-bold tracking-tight ${pct ? "text-brand-red" : "text-night"}`}>{formatPrice(product.price)}</p>
    </div>
  );
}

/** Disponibilité réelle du produit (stock, fabrication sur commande, délai). */
export function StockLine({ product }) {
  const { t } = useI18n();
  const text = product.availability === "out_of_stock"
    ? t("cart.stock.out")
    : product.inStock ? t("stock.in") : product.availability === "made_to_order" ? t("stock.madeToOrder") : t("stock.request");
  return (
    <p className={`text-[12px] ${product.availability === "out_of_stock" ? "text-red-700" : product.inStock ? "text-trust" : "text-slate"}`}>
      {text}
      {product.leadTimeDays ? ` · ${t("stock.leadTime", { n: product.leadTimeDays })}` : ""}
    </p>
  );
}

export function Thumb({ product, className = "" }) {
  return product.image
    ? <img src={product.image} alt="" loading="lazy" decoding="async" className={`object-contain ${className}`} />
    : <LineArt stroke="#9aa7b8" className={className} />;
}

/**
 * Carte produit de la vitrine : remise, garder de côté, note, prix barré et ajout au panier.
 * Chaque élément n'apparaît que si la donnée existe (offre en cours, avis publiés).
 */
export default function StoreProductCard({ product: p, offer, rating }) {
  const { t } = useI18n();
  const compareAt = offer?.compareAtPrice ?? null;
  const pct = discountPercent(p.price, compareAt, p.onQuote);
  const meta = [p.reference, p.brand].filter(Boolean).join(" · ");
  return (
    <article className="group relative flex h-full flex-col bg-white p-3 sm:p-4">
      <div className="absolute left-3 top-3 z-10 sm:left-4 sm:top-4"><DiscountBadge pct={pct} /></div>
      <div className="absolute right-2 top-2 z-10 sm:right-3 sm:top-3"><SaveButton product={p} /></div>
      <Link to={productPath(p)} tabIndex={-1} aria-hidden="true" className="flex aspect-square w-full items-center justify-center overflow-hidden">
        <Thumb product={p} className="max-h-[200px] w-full max-w-[200px] transition-transform duration-300 group-hover:scale-105" />
      </Link>
      <h3 className="mt-3 line-clamp-2 min-h-[2lh] text-[13.5px] font-medium leading-snug text-night">
        <Link to={productPath(p)} className="hover:text-link hover:underline">{p.name}</Link>
      </h3>
      {meta && <p className="mt-0.5 line-clamp-1 text-[12px] text-slate">{meta}</p>}
      {rating && (
        <p className="mt-1.5 flex items-center gap-1.5">
          <Stars value={rating.average} size={13} />
          <span className="text-[12px] text-slate">{t("store.reviews", { n: rating.count })}</span>
        </p>
      )}
      <div className="mt-auto flex flex-wrap items-end justify-between gap-x-2 gap-y-1 pt-3">
        <PriceBlock product={p} compareAt={compareAt} />
        <CartButton product={p} />
      </div>
      <div className="mt-1"><StockLine product={p} /></div>
    </article>
  );
}

/** Grille encadrée, séparateurs de 1 px quel que soit le nombre de colonnes. */
export function ProductGrid({ products, cols, store }) {
  return (
    <div className="overflow-hidden rounded-card border border-mist bg-white">
      <ul className={`grid gap-px ${cols}`}>
        {products.map((p) => (
          <li key={p.id} className="shadow-[0_0_0_1px_var(--color-mist)]">
            <StoreProductCard product={p} offer={store.byProduct.get(p.id)} rating={store.rating(p.id)} />
          </li>
        ))}
      </ul>
    </div>
  );
}
