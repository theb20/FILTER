import { Link } from "react-router-dom";
import { ChevronDown, Download, Lock } from "lucide-react";
import PaymentMethods from "../PaymentMethods.jsx";
import { useI18n } from "../../i18n/i18nContext.js";

const Row = ({ label, children, className = "" }) => (
  <div className={`flex justify-between gap-3 ${className}`}><dt>{label}</dt><dd className="text-right">{children}</dd></div>
);

// Bouton de commande : pastille jaune, texte bleu nuit.
const checkoutBtn =
  "w-full rounded-[8px] btn-brand px-5 py-2.5 text-[14px] font-bold text-night focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500";

/**
 * Colonne de droite : affichage seul, les montants viennent de lib/cartTotals.computeTotals.
 * Premier encadré : livraison offerte, sous-total et commande. Second : détail, remise, devis et paiement.
 */
export default function OrderSummary({
  totals, vatRate, empty, blocked, blockReason, count, note, onNote, onCheckout, onDownloadQuote, quote, quoteThresholds,
  shipping, delivery, promo,
}) {
  const { t, formatPrice } = useI18n();

  return (
    <aside data-guide="cart-summary" className="h-fit space-y-2.5 lg:sticky lg:top-3" aria-label={t("cart.summary")}>
      {/* 1. L'essentiel : ce que je paie et comment je continue. */}
      <div className="rounded-[6px] bg-white p-4 shadow-card">
        {shipping}
        <p className="mt-3 text-[17px] text-night">
          {t("cart.subtotalCount", { n: count })} <span className="font-bold">{formatPrice(totals.subtotal)}</span>
        </p>

        <div className="mt-3">
          <label htmlFor="order-note" className="block text-[12.5px] text-gray-700">
            {t("cart.note.label")} <span className="text-gray-500">{t("auth.optional")}</span>
          </label>
          <input id="order-note" value={note} onChange={(e) => onNote(e.target.value)} maxLength={200} placeholder={t("cart.note.placeholder")}
            className="mt-1 w-full rounded-[6px] border border-gray-300 px-2.5 py-1.5 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-night" />
        </div>

        <button type="button" onClick={onCheckout} disabled={empty || blocked} aria-describedby={blocked ? "checkout-blocked" : undefined}
          className={`${checkoutBtn} mt-3`}>
          {t("cart.checkout")}
        </button>
        {blocked && (
          <p id="checkout-blocked" role="alert" className="mt-2 text-[12.5px] text-red-700">
            {t(blockReason === "quote" ? "cart.blockedQuote" : "cart.blocked")}
          </p>
        )}
        <p className="mt-2 flex items-center justify-center gap-1.5 text-[11.5px] text-gray-500">
          <Lock size={11} aria-hidden="true" /> {t("reassure.pay.title")}
        </p>
      </div>

      {/* 2. Le détail : livraison, remise, taxes. */}
      <details open className="group rounded-[6px] bg-white shadow-card">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-night">
          <span className="text-[14px] font-bold text-night">{t("cart.details")}</span>
          <ChevronDown size={17} className="text-gray-500 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>

        <div className="space-y-4 px-4 pb-4">
          {delivery}
          {promo}

          <dl className="space-y-1.5 border-t border-gray-200 pt-3 text-[13px]" aria-live="polite" aria-atomic="true">
            <Row label={t("cart.subtotal")}>{formatPrice(totals.subtotal)}</Row>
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
          {vatRate !== null && <p className="text-[11.5px] text-gray-500">{t("cart.vatNote")}</p>}
        </div>
      </details>

      {/* 3. Devis : visible à partir des seuils (nombre d'articles ou montant HT). */}
      {quote.eligible ? (
        <div className="rounded-[6px] bg-white p-4 shadow-card">
          <Link to="/quote" className="block rounded-[8px] border border-gray-300 px-5 py-2 text-center text-[13px] font-semibold text-night hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
            {t("cart.quote")}
          </Link>
          <button type="button" onClick={onDownloadQuote}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 text-[12.5px] font-medium text-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
            <Download size={14} aria-hidden="true" /> {t("cart.quotePdf")}
          </button>
        </div>
      ) : quoteThresholds.minItems === null && quoteThresholds.minAmount === null ? null : (
        <p className="rounded-[6px] bg-white p-4 text-[12.5px] text-gray-700 shadow-card" aria-live="polite">
          {t("cart.quote.locked", { items: quoteThresholds.minItems ?? "—", amount: quoteThresholds.minAmount === null ? "—" : formatPrice(quoteThresholds.minAmount) })}
          {!empty && (
            <span className="mt-1 block font-medium">
              {t("cart.quote.remaining", { items: quote.remainingItems, amount: formatPrice(quote.remainingAmount) })}
            </span>
          )}
        </p>
      )}

      <div className="rounded-[6px] bg-white p-4 shadow-card">
        <p className="mb-2 text-[12.5px] text-gray-600">{t("footer.accept")}</p>
        <PaymentMethods />
      </div>
    </aside>
  );
}
