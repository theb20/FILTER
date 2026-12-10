import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { card } from "./ui.js";

const Row = ({ label, children, className = "" }) => (
  <div className={`flex justify-between gap-3 ${className}`}>
    <dt>{label}</dt>
    <dd className="text-right">{children}</dd>
  </div>
);

// Colonne de droite du tunnel : articles figés (plus de modification de quantité ici), puis les montants.
// Les montants viennent de lib/cartTotals.computeTotals ; le serveur les refige à la création de la commande.
export default function CheckoutTotals({ lines, totals, vatRate, count, children }) {
  const { t, formatPrice } = useI18n();

  return (
    <aside className="space-y-2.5 lg:sticky lg:top-3" aria-label={t("cart.summary")}>
      <div className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-bold text-night">{t("cart.summary")}</h2>
          <Link to="/basket" className="text-[12.5px] font-medium text-link hover:underline">{t("checkout.editCart")}</Link>
        </div>

        <ul className="mt-3 space-y-2.5 border-t border-gray-100 pt-3">
          {lines.map((line) => (
            <li key={line.id} className="flex items-start gap-2.5">
              {line.image ? (
                <img src={line.image} alt="" width="40" height="40" loading="lazy" className="h-10 w-10 shrink-0 rounded-[6px] object-contain" />
              ) : (
                <span aria-hidden="true" className="h-10 w-10 shrink-0 rounded-[6px] bg-gray-50" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium text-night">{line.name}</span>
                <span className="block text-[12px] text-gray-500">{t("checkout.qty", { n: line.quantity })}</span>
              </span>
              <span className="shrink-0 text-[12.5px] font-medium text-night">{formatPrice(line.total)}</span>
            </li>
          ))}
        </ul>

        <dl className="mt-3 space-y-1.5 border-t border-gray-200 pt-3 text-[13px]" aria-live="polite" aria-atomic="true">
          <Row label={t("cart.subtotalCount", { n: count })}>{formatPrice(totals.subtotal)}</Row>
          {totals.discount > 0 && <Row label={t("cart.discount")} className="text-green-700">−{formatPrice(totals.discount)}</Row>}
          <Row label={t("cart.shipping")}>
            {totals.freeShipping ? <span className="font-medium text-green-700">{t("cart.free")}</span> : formatPrice(totals.shipping)}
          </Row>
          <Row label={t("cart.ht")} className="border-t border-gray-200 pt-1.5 font-medium">{formatPrice(totals.ht)}</Row>
          {vatRate !== null && <Row label={t("cart.vat", { rate: Math.round(vatRate * 100) })} className="text-gray-600">{formatPrice(totals.vat)}</Row>}
          <Row label={vatRate !== null ? t("cart.ttc") : t("cart.ht")} className="border-t border-gray-200 pt-2 text-[17px] font-bold text-night">
            {formatPrice(vatRate !== null ? totals.ttc : totals.ht)}
          </Row>
        </dl>

        {children}

        <p className="mt-3 flex items-center justify-center gap-1.5 text-[11.5px] text-gray-500">
          <Lock size={11} aria-hidden="true" /> {t("reassure.pay.title")}
        </p>
      </div>
    </aside>
  );
}
