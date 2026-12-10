import { Link } from "react-router-dom";
import LineArt from "../LineArt.jsx";
import { productPath } from "../../lib/seo.js";
import { useI18n } from "../../i18n/i18nContext.js";

// « Gardés pour plus tard » : grille de vignettes sous le panier, chacune ramenée au panier en un clic.
export default function SavedItems({ lines, onMoveToCart, onRemove }) {
  const { t, formatPrice } = useI18n();
  if (!lines.length) return null;

  return (
    <section data-guide="cart-saved" className="rounded-[6px] bg-white p-5 shadow-card" aria-labelledby="saved-title">
      <h2 id="saved-title" className="text-[20px] font-medium text-night">{t("cart.saved.title")} ({lines.length})</h2>
      <ul className="mt-4 grid gap-4 border-t border-gray-200 pt-4 sm:grid-cols-2 xl:grid-cols-3">
        {lines.map((l) => {
          const to = productPath(l);
          return (
            <li key={l.id} className="flex gap-3">
              <Link to={to} aria-label={l.name} className="flex h-[88px] w-[88px] shrink-0 items-center justify-center rounded-[6px] bg-gray-50">
                {l.image ? <img src={l.image} alt="" loading="lazy" className="h-full w-full object-contain p-1.5" /> : <LineArt stroke="#9ca3af" className="h-14" />}
              </Link>
              <div className="flex min-w-0 flex-1 flex-col">
                <Link to={to} className="line-clamp-2 text-[14px] font-medium leading-snug text-link underline-offset-2 hover:underline hover:text-brand-red">{l.name}</Link>
                <p className="mt-0.5 text-[15px] font-bold text-night">{l.onQuote ? t("price.onQuote") : formatPrice(l.price)}</p>
                <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-2">
                  <button type="button" onClick={() => onMoveToCart(l.id)}
                    className="rounded-[8px] border border-gray-300 bg-white px-3 py-1 text-[12.5px] font-semibold text-night hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
                    {t("cart.saved.move")}
                  </button>
                  <button type="button" onClick={() => onRemove(l.id)} aria-label={t("cart.remove", { name: l.name })}
                    className="text-[12.5px] text-link underline-offset-2 hover:text-brand-red hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
                    {t("cart.removeShort")}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
