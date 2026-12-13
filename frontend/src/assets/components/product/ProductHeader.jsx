import { Link } from "react-router-dom";
import { Info, Mail, Store, X } from "lucide-react";
import { FaFacebookF, FaWhatsapp } from "react-icons/fa";
import Stars from "../Stars.jsx";
import { useI18n } from "../../i18n/i18nContext.js";
import { badgeDark, badgeSoft } from "./ui.js";

/**
 * En-tête pleine largeur de la fiche : fil d'Ariane, partage, marque, titre, repères et avis.
 * Chaque ligne disparaît quand sa donnée est absente (aucun libellé vide, aucune valeur inventée).
 *
 * @param {{
 *   product: any,
 *   stats: { average: number, count: number },
 *   crumbs: [string, string][],
 *   shareUrl: string,
 *   shareText?: string,
 *   onReviews: () => void,
 * }} props
 */
export default function ProductHeader({ product, stats, crumbs, shareUrl, shareText = "", onReviews }) {
  const message = shareText || product.name;
  const { t, locale } = useI18n();
  const madeToOrder = product.availability === "made_to_order";
  const enc = encodeURIComponent;
  const shareButton =
    "inline-flex h-8 w-8 items-center justify-center rounded-full text-night transition-colors hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night";

  return (
    <header className="border-b border-gray-200 pb-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label={t("prod.breadcrumb")} data-guide="product-breadcrumb" className="min-w-0 text-[12.5px]">
          <ol className="flex flex-wrap items-center gap-1.5 text-gray-600">
            {crumbs.filter(([label]) => label).map(([label, to]) => (
              <li key={to} className="flex items-center gap-1.5">
                <Link to={to} className="underline-offset-2 hover:text-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">{label}</Link>
                <span aria-hidden="true" className="text-gray-400">/</span>
              </li>
            ))}
            <li aria-current="page" className="max-w-[46ch] truncate font-medium text-night">{product.name}</li>
          </ol>
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="mr-1 text-[13px] text-gray-600">{t("blog.share")}</span>
          <a href={`https://wa.me/?text=${enc(`${message}\n${shareUrl}`)}`} target="_blank" rel="noopener noreferrer"
            aria-label={`${t("blog.share")} WhatsApp`} className={shareButton}>
            <FaWhatsapp size={17} aria-hidden="true" />
          </a>
          <a href={`https://www.facebook.com/sharer/sharer.php?u=${enc(shareUrl)}`} target="_blank" rel="noopener noreferrer"
            aria-label={`${t("blog.share")} Facebook`} className={shareButton}>
            <FaFacebookF size={15} aria-hidden="true" />
          </a>
          <a href={`mailto:?subject=${enc(product.name)}&body=${enc(`${message}\n\n${shareUrl}`)}`}
            aria-label={`${t("blog.share")} e-mail`} className={shareButton}>
            <Mail size={17} aria-hidden="true" />
          </a>
          <a href={`https://twitter.com/intent/tweet?text=${enc(message)}&url=${enc(shareUrl)}`} target="_blank" rel="noopener noreferrer"
            aria-label={`${t("blog.share")} X`} className={shareButton}>
            <X size={18} aria-hidden="true" />
          </a>
        </div>
      </div>

      {product.brand && (
        <p className="mt-5 flex flex-wrap items-center gap-2 text-[14px]">
          <span className="font-semibold text-night">{product.brand}</span>
          <Link to={`/category?brand=${encodeURIComponent(product.brand)}`}
            className="inline-flex items-center gap-1 text-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
            <Store size={14} aria-hidden="true" /> {t("pd.brandShop")}
          </Link>
        </p>
      )}

      <h1 className="mt-2 line-clamp-2 text-[24px] font-bold leading-snug text-night sm:text-[28px]">{product.name}</h1>

      {/* Repères : uniquement ce que le catalogue renseigne réellement. */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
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
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
          <Stars value={stats.average} size={15} />
          <span className="font-semibold text-night">{stats.average.toLocaleString(locale)}</span>
          <button type="button" onClick={onReviews}
            className="text-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
            {t("pd.reviews.count", { n: stats.count })}
          </button>
          <Info size={14} aria-hidden="true" title={t("pd.reviews.based", { n: stats.count })} className="text-gray-500" />
        </p>
      )}
    </header>
  );
}
