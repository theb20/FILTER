import { Link } from "react-router-dom";
import LineArt from "../LineArt.jsx";
import { productPath } from "../../lib/seo.js";
import { useI18n } from "../../i18n/i18nContext.js";

/**
 * Vignette produit de l'accueil : photo sur fond neutre, nom sur deux lignes, référence et marque, prix.
 *
 * Volontairement sans cœur « favoris », badge promotionnel, étoiles ni prix barré : le catalogue n'expose
 * ni liste d'envies, ni promotion datée, ni note agrégée dans la liste des produits. Le jour où le contrat
 * les porte, ils se branchent ici sans toucher aux sections qui utilisent la vignette.
 */
export default function ProductTile({ product: p, className = "" }) {
  const { t, formatPrice } = useI18n();
  const meta = [p.reference, p.brand].filter(Boolean).join(" · ");

  return (
    <article className={`h-full ${className}`}>
      <Link
        to={productPath(p)}
        className="group flex h-full flex-col rounded-card border border-mist bg-white p-4 transition duration-200 ease-out hover:-translate-y-1 hover:border-action hover:shadow-pop"
      >
        <span className="flex h-40 items-center justify-center overflow-hidden rounded-[8px] bg-muted">
          {p.image
            ? <img src={p.image} alt="" loading="lazy" width="160" height="160" className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-105" />
            : <LineArt stroke="#9aa7b8" className="h-28" />}
        </span>

        <h3 className="mt-3 line-clamp-2 min-h-[2.8rem] text-body font-medium leading-snug text-night group-hover:underline">
          {p.name}
        </h3>

        {meta && <p className="mt-1 line-clamp-1 text-small text-slate">{meta}</p>}

        <p className="mt-auto pt-3 text-[18px] font-bold tracking-tight text-night">
          {p.onQuote ? t("price.onQuote") : formatPrice(p.price)}
        </p>
      </Link>
    </article>
  );
}
