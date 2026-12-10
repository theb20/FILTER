import { Link } from "react-router-dom";
import { Store } from "lucide-react";
import Stars from "../Stars.jsx";
import { useI18n } from "../../i18n/i18nContext.js";
import { badgeDark, badgeSoft } from "./ui.js";

/**
 * En-tête de la fiche, pleine largeur au-dessus des deux colonnes : marque, titre, repères, note.
 * Chaque ligne disparaît quand sa donnée est absente (aucun libellé vide, aucune valeur inventée).
 *
 * @param {{
 *   product: any,
 *   stats: { average: number, count: number },
 *   onReviews: () => void,
 * }} props
 */
export default function ProductHeader({ product, stats, onReviews }) {
  const { t, locale } = useI18n();
  const madeToOrder = product.availability === "made_to_order";

  return (
    <header className="border-b border-gray-200 pb-4">
      {product.brand && (
        <p className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="font-semibold uppercase tracking-wide text-night">{product.brand}</span>
          <Link to={`/category?brand=${encodeURIComponent(product.brand)}`}
            className="inline-flex items-center gap-1 text-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
            <Store size={12} aria-hidden="true" /> {t("pd.brandShop")}
          </Link>
        </p>
      )}

      <h1 className="mt-1.5 line-clamp-2 text-[24px] font-bold leading-snug text-night sm:text-[28px]">{product.name}</h1>

      {/* Repères : uniquement ce que le catalogue renseigne réellement. */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {madeToOrder && <span className={badgeDark}>{t("stock.madeToOrder")}</span>}
        <span className={badgeSoft}>{t("prod.reference")} {product.reference}</span>
        {product.categoryName && (
          <Link to={`/category?cat=${product.category}`} className={`${badgeSoft} hover:bg-gray-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night`}>
            {product.categoryName}
          </Link>
        )}
      </div>

      {/* Note et avis : affichés seulement si des avis existent. Le nombre de ventes n'est pas suivi : rien n'est affiché. */}
      {stats.count > 0 && (
        <p className="mt-2.5 flex flex-wrap items-center gap-2 text-[13px]">
          <Stars value={stats.average} size={15} />
          <span className="font-semibold text-night">{stats.average.toLocaleString(locale)}</span>
          <button type="button" onClick={onReviews}
            className="text-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
            {t("pd.reviews.count", { n: stats.count })}
          </button>
        </p>
      )}
    </header>
  );
}
