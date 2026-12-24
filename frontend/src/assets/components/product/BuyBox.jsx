import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, Headphones, RotateCcw, ShieldCheck, ShoppingCart, Truck } from "lucide-react";
import PaymentMethods, { METHODS } from "../PaymentMethods.jsx";
import QtyStepper from "../cart/QtyStepper.jsx";
import StockBadge from "../cart/StockBadge.jsx";
import VariantSelector from "./VariantSelector.jsx";
import DeliveryPromise from "./DeliveryPromise.jsx";
import { useCommerce } from "../../store/siteStore.js";
import { clampQty } from "../../lib/cartMath.js";
import { MAX_QTY, lineStatus } from "../../lib/cartLines.js";
import { tierRows } from "../../lib/productUtils.js";
import { flyToCart } from "../../animation/gsapSetup.js";
import { useCartStore } from "../../store/cartStore.js";
import { useNotify } from "../../configurations/notificationContext.js";
import { useI18n } from "../../i18n/i18nContext.js";
import { badgePromo, btnDark, btnPrimary, linkQuiet, rule, softBox } from "./ui.js";

// Réassurances : textes du bandeau déjà utilisé ailleurs sur le site (rien n'est promis en plus ici).
const PROMISES = [
  { key: "ship", Icon: Truck },
  { key: "returns", Icon: RotateCcw },
  { key: "pay", Icon: ShieldCheck },
  { key: "support", Icon: Headphones },
];

/**
 * Colonne d'achat : prix, remises par volume, déclinaisons, quantité, commande, livraison et réassurances.
 *
 * @param {{ product: any }} props
 */
export default function BuyBox({ product }) {
  const { t, formatPrice } = useI18n();
  const notify = useNotify();
  const navigate = useNavigate();
  const addItem = useCartStore((s) => s.addItem);
  const [qty, setQty] = useState(1);
  const [tiersOpen, setTiersOpen] = useState(false);
  const VAT_RATE = useCommerce().vatRate;

  const status = lineStatus(product.availability);
  const stockLimit = product.availabilityQuantity ?? MAX_QTY;
  const rows = tierRows(product.price, product.volumeTiers.map((x) => ({ minQty: x.minQuantity, percent: x.percent })));
  const firstTier = rows[0] ?? null;
  const ht = product.price * qty;
  const ttc = VAT_RATE === null ? null : Math.round(ht * (1 + VAT_RATE));

  const add = (e) => {
    flyToCart(e.currentTarget);
    addItem(product, qty);
    notify(t("cart.added", { name: product.name }), "success");
  };
  const orderNow = (e) => {
    flyToCart(e.currentTarget);
    addItem(product, qty);
    navigate("/basket");
  };

  // Produit sur devis : ni prix, ni panier. Une seule action, la demande de devis.
  if (product.onQuote) {
    return (
      <div data-guide="product-buy">
        <p className="text-[32px] font-bold leading-none text-night sm:text-[36px]">{t("price.onQuote")}</p>
        <p className="mt-2 text-[13px] text-gray-700">{t("pd.quoteLead")}</p>
        <div className="mt-4"><StockBadge status={status} stock={stockLimit} leadTimeDays={null} /></div>
        <Link to="/quote" className={`${btnPrimary} mt-5`}>{t("price.askQuote")} <ChevronRight size={16} aria-hidden="true" /></Link>
        <DeliveryPromise product={product} />
        <Reassurance />
      </div>
    );
  }

  return (
    <div data-guide="product-buy">
      {/* Prix. Le prix conseillé barré et le pourcentage de remise n'existent pas encore au catalogue : rien n'est affiché. */}
      <p className="text-[32px] font-bold leading-none text-night sm:text-[36px]">{formatPrice(product.price)}</p>
      <p className="mt-1.5 text-[13px] text-gray-600">{VAT_RATE !== null ? t("pd.priceNote", { rate: Math.round(VAT_RATE * 100) }) : t("pd.priceNoTax")}</p>

      {/* Remise par volume : la règle vient du catalogue, le détail s'ouvre au clic. */}
      {firstTier && (
        <>
          <button type="button" onClick={() => setTiersOpen((v) => !v)} aria-expanded={tiersOpen}
            className="mt-3 inline-flex items-center gap-2 text-[13px] font-medium text-night hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
            <span className={badgePromo}>−{rows[rows.length - 1].percent} %</span>
            {t("pd.tier.lead", { qty: firstTier.minQty })}
            <ChevronRight size={14} aria-hidden="true" className={`transition-transform ${tiersOpen ? "rotate-90" : ""}`} />
          </button>
          {tiersOpen && (
            <table className="mt-2 w-full overflow-hidden rounded-[8px] text-[13px]">
              <caption className="sr-only">{t("pd.tiers")}</caption>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.minQty} className={i % 2 ? "bg-white" : "bg-gray-100"}>
                    <th scope="row" className="px-3 py-1.5 text-left font-medium text-gray-700">{t("pd.tier.from", { qty: r.minQty })}</th>
                    <td className="px-3 py-1.5 text-green-700">−{r.percent} %</td>
                    <td className="px-3 py-1.5 text-right font-semibold text-night">{formatPrice(r.unit)} <span className="font-normal text-gray-500">/ {t("pd.unit")}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {/* Montants et moyens de paiement acceptés. */}
      <div className={`${softBox} mt-4`}>
        <dl className="space-y-1 text-[13px]">
          <div className="flex justify-between gap-3">
            <dt className="text-gray-600">{t("pd.amount.ht")}</dt>
            <dd className="font-semibold text-night">{formatPrice(ht)}</dd>
          </div>
          {ttc !== null && (
            <div className="flex justify-between gap-3">
              <dt className="text-gray-600">{t("pd.amount.ttc", { rate: Math.round(VAT_RATE * 100) })}</dt>
              <dd className="font-semibold text-night">{formatPrice(ttc)}</dd>
            </div>
          )}
        </dl>
        <p className="mt-2 border-t border-gray-200 pt-2 text-[12.5px] text-gray-600">
          {t("pd.payableWith", { methods: METHODS.map((m) => m.name).join(", ") })}
        </p>
      </div>

      {/* Déclinaisons : absentes du catalogue aujourd'hui, le bloc ne s'affiche pas. */}
      <div className="mt-4"><VariantSelector groups={product.variants} /></div>

      <div className="mt-4"><StockBadge status={status} stock={stockLimit} leadTimeDays={null} /></div>

      <div className="mt-3">
        <p className="mb-1 text-[13px] font-medium text-gray-700">{t("prod.quantity")}</p>
        <QtyStepper value={qty} max={stockLimit} name={product.name} onChange={(n) => setQty(clampQty(n, stockLimit))} />
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
        <button type="button" onClick={orderNow} disabled={status === "out"} className={btnPrimary}>{t("pd.orderNow")}</button>
        <button type="button" onClick={add} disabled={status === "out"} className={btnDark}>
          <ShoppingCart size={17} aria-hidden="true" /> {t("list.addToCart")}
        </button>
      </div>

      <p className="mt-2.5"><Link to="/quote" className={linkQuiet}>{t("pd.quote")}</Link></p>

      <DeliveryPromise product={product} />
      <Reassurance />
    </div>
  );
}

// Réassurances compactes, puis les logos de paiement.
function Reassurance() {
  const { t } = useI18n();
  return (
    <div className={`${rule} mt-5 pt-4`}>
      <ul className="space-y-2">
        {PROMISES.map(({ key, Icon }) => (
          <li key={key} className="flex gap-2.5 text-[13px] leading-snug">
            <Icon size={15} className="mt-0.5 shrink-0 text-gray-500" aria-hidden="true" />
            <span><strong className="font-semibold text-night">{t(`reassure.${key}.title`)}</strong> <span className="text-gray-600">— {t(`reassure.${key}.text`)}</span></span>
          </li>
        ))}
      </ul>
      <p className="mb-2 mt-4 text-[12.5px] text-gray-600">{t("footer.accept")}</p>
      <PaymentMethods />
    </div>
  );
}
