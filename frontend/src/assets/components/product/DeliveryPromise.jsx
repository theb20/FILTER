import { useState } from "react";
import { MapPin, Store, Truck } from "lucide-react";
import { addBusinessDays, deliveryWindow } from "../../lib/cartTotals.js";
import { useCommerce, useSite } from "../../store/siteStore.js";
import { useCartStore } from "../../store/cartStore.js";
import { useI18n } from "../../i18n/i18nContext.js";
import { linkQuiet, rule } from "./ui.js";

/**
 * « Livraison et promesses » : vendeur, zone de livraison, date estimée et frais.
 * Tout vient des réglages commerciaux du backoffice (zones, seuil de livraison offerte, TVA) et du délai du produit.
 * Une règle non renseignée n'est pas affichée : rien n'est estimé à la place.
 *
 * @param {{ product: any }} props
 */
export default function DeliveryPromise({ product }) {
  const { t, locale, formatPrice } = useI18n();
  const site = useSite();
  const { zones, defaultZone, freeShippingThreshold } = useCommerce();
  // Même zone que le panier : le choix fait ici est celui du récapitulatif de commande.
  const cartZone = useCartStore((s) => s.zone);
  const setCartZone = useCartStore((s) => s.setZone);
  const [editing, setEditing] = useState(false);

  const zone = zones.find((z) => z.id === (cartZone || defaultZone)) ?? zones[0] ?? null;
  const fmtDate = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" });

  // Date estimée = délai de fabrication du produit, puis délai de la zone (en jours ouvrés).
  const lead = product.leadTimeDays ?? 0;
  const start = lead > 0 ? addBusinessDays(new Date(), lead) : new Date();
  const window = zone ? deliveryWindow(start, zone) : null;

  // Livraison offerte : seulement si la zone y donne droit ET que ce produit atteint déjà le seuil à l'unité.
  const freeEligible = zone?.freeEligible && freeShippingThreshold !== null;
  const freeNow = Boolean(freeEligible && !product.onQuote && product.price >= freeShippingThreshold);

  const row = (Icon, label, value) => (
    <li className="flex gap-2.5 py-2">
      <Icon size={15} className="mt-0.5 shrink-0 text-gray-500" aria-hidden="true" />
      <span className="min-w-0 text-[13px] leading-snug">
        <span className="text-gray-600">{label} </span>
        <span className="font-medium text-night">{value}</span>
      </span>
    </li>
  );

  return (
    <section className={`${rule} mt-5 pt-4`} aria-labelledby="pd-delivery-title">
      <h2 id="pd-delivery-title" className="text-[15px] font-bold text-night">{t("pd.delivery.title")}</h2>
      <ul className="mt-1 divide-y divide-gray-100">
        {site.name && row(Store, t("pd.delivery.soldBy"), site.name)}

        {zone && (
          <li className="flex gap-2.5 py-2">
            <MapPin size={15} className="mt-0.5 shrink-0 text-gray-500" aria-hidden="true" />
            <div className="min-w-0 flex-1 text-[13px] leading-snug">
              <span className="text-gray-600">{t("pd.delivery.shipTo")} </span>
              <span className="font-medium text-night">{zone.name}</span>
              {zones.length > 1 && (
                <>
                  {" — "}
                  <button type="button" onClick={() => setEditing((v) => !v)} aria-expanded={editing} className={linkQuiet}>
                    {t("pd.delivery.change")}
                  </button>
                </>
              )}
              {editing && zones.length > 1 && (
                <select value={zone.id} aria-label={t("cart.zone.label")}
                  onChange={(e) => { setCartZone(e.target.value); setEditing(false); }}
                  className="mt-1.5 block w-full rounded-[6px] border border-gray-300 bg-white px-2 py-1.5 text-[13px] text-night focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
                  {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                </select>
              )}
            </div>
          </li>
        )}

        {window && row(Truck, t("pd.delivery.eta"), t("pd.delivery.between", { from: fmtDate.format(window.from), to: fmtDate.format(window.to) }))}

        {zone && (
          <li className="flex gap-2.5 py-2">
            <Truck size={15} className="mt-0.5 shrink-0 text-gray-500" aria-hidden="true" />
            <span className="min-w-0 text-[13px] leading-snug">
              <span className="text-gray-600">{t("pd.delivery.fee")} </span>
              {freeNow ? (
                <>
                  <s className="text-gray-500">{formatPrice(zone.fee)}</s>{" "}
                  <strong className="font-bold uppercase text-green-700">{t("pd.delivery.free")}</strong>
                </>
              ) : (
                <>
                  <span className="font-medium text-night">{formatPrice(zone.fee)}</span>
                  {freeEligible && <span className="text-gray-600"> · {t("pd.delivery.freeFrom", { amount: formatPrice(freeShippingThreshold) })}</span>}
                </>
              )}
            </span>
          </li>
        )}
      </ul>
    </section>
  );
}
