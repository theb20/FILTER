import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShoppingCart } from "lucide-react";
import LineArt from "../LineArt.jsx";
import { lineStatus } from "../../lib/cartLines.js";
import { flyToCart } from "../../animation/gsapSetup.js";
import { useCartStore } from "../../store/cartStore.js";
import { useNotify } from "../../configurations/notificationContext.js";
import { useI18n } from "../../i18n/i18nContext.js";
import { btnDark, btnPrimary } from "./ui.js";

/**
 * Barre d'achat fixe : elle glisse depuis le bas dès que le bloc d'achat sort de l'écran.
 * Sur mobile, seuls le prix et le bouton principal restent.
 *
 * @param {{ product: any, watch: { current: Element | null } }} props
 */
export default function StickyBuyBar({ product, watch }) {
  const { t, formatPrice } = useI18n();
  const notify = useNotify();
  const navigate = useNavigate();
  const addItem = useCartStore((s) => s.addItem);
  const [shown, setShown] = useState(false);
  const status = lineStatus(product.availability);

  useEffect(() => {
    const el = watch?.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setShown(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [watch]);

  // Pendant que la barre est visible, le bouton d'aide flottant remonte (règle dans src/index.css).
  useEffect(() => {
    document.body.classList.toggle("ff-buybar", shown);
    return () => document.body.classList.remove("ff-buybar");
  }, [shown]);

  const add = (e) => {
    flyToCart(e.currentTarget);
    addItem(product, 1);
    notify(t("cart.added", { name: product.name }), "success");
  };
  const orderNow = (e) => {
    flyToCart(e.currentTarget);
    addItem(product, 1);
    navigate("/basket");
  };

  const thumb = product.media?.[0]?.url ?? product.image;
  const tab = shown ? 0 : -1;

  return (
    <div aria-hidden={!shown}
      className={`fixed inset-x-0 bottom-0 z-[900] border-t border-gray-200 bg-white/95 backdrop-blur transition-transform duration-300 ease-out ${shown ? "translate-y-0" : "pointer-events-none translate-y-full"}`}>
      <div className="mx-auto flex max-w-[1180px] items-center gap-3 py-2.5 pl-3 pr-3 sm:pr-4">
        <span className="hidden h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[6px] bg-gray-100 sm:flex">
          {thumb ? <img src={thumb} alt="" className="h-full w-full object-contain p-1" /> : <LineArt stroke="#9ca3af" className="h-8" />}
        </span>

        <span className="hidden min-w-0 flex-1 sm:block">
          <span className="block truncate text-[14px] font-semibold text-night">{product.name}</span>
          <span className="block truncate text-[12.5px] text-gray-600">
            {t("prod.reference")} {product.reference}{product.brand ? ` · ${product.brand}` : ""}
          </span>
        </span>

        {/* Prix. Le prix conseillé barré et le pourcentage n'existent pas au catalogue : seul le prix réel s'affiche. */}
        <span className="shrink-0 sm:text-right">
          <span className="block whitespace-nowrap text-[17px] font-bold text-night">
            {product.onQuote ? t("price.onQuote") : formatPrice(product.price)}
          </span>
        </span>

        {product.onQuote ? (
          <Link to="/quote" tabIndex={tab} className={`${btnPrimary} ml-auto h-11 w-auto shrink-0 px-4 text-[14px] sm:ml-0`}>
            {t("price.askQuote")}
          </Link>
        ) : (
          <span className="ml-auto flex min-w-0 flex-1 shrink-0 items-center gap-2 sm:ml-0 sm:flex-none">
            <button type="button" onClick={orderNow} disabled={status === "out" || !shown} tabIndex={tab}
              className={`${btnPrimary} h-11 w-full px-4 text-[14px] sm:w-auto`}>
              {t("pd.orderNow")}
            </button>
            {/* Sur mobile, seul le bouton principal reste : l'enveloppe masque le second (le jeton porte déjà `inline-flex`). */}
            <span className="hidden sm:block">
              <button type="button" onClick={add} disabled={status === "out" || !shown} tabIndex={tab}
                className={`${btnDark} h-11 w-auto whitespace-nowrap px-4 text-[14px]`}>
                <ShoppingCart size={16} aria-hidden="true" /> {t("list.addToCart")}
              </button>
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
