import { useI18n } from "../../i18n/i18nContext.js";
import { DIAL_CODE } from "../../lib/checkout.js";

const Block = ({ title, onEdit, editLabel, children }) => (
  <div className="rounded-[8px] border border-gray-200 p-3.5">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-[13px] font-semibold text-night">{title}</h3>
      <button type="button" onClick={onEdit} className="text-[12.5px] font-medium text-link hover:underline">{editLabel}</button>
    </div>
    <div className="mt-2 text-[13px] leading-6 text-gray-700">{children}</div>
  </div>
);

const AddressBlock = ({ address, countryName }) => (
  <>
    {address.contactName && <p className="font-medium text-night">{address.contactName}</p>}
    <p>{address.line1}</p>
    {address.line2 && <p>{address.line2}</p>}
    <p>{[address.postalCode, address.city, address.region].filter(Boolean).join(" ")}</p>
    <p>{countryName(address.country)}</p>
    {address.phone && <p>{`${DIAL_CODE} ${address.phone}`}</p>}
  </>
);

// Dernière relecture avant l'envoi : adresses, livraison, paiement, références. Chaque bloc renvoie à son étape.
export default function ReviewPanel({ shipping, billing, sameBilling, zone, deliveryWindow, method, customerReference, note, onGo }) {
  const { t, lang, locale, formatPrice } = useI18n();
  const regions = new Intl.DisplayNames([lang], { type: "region" });
  const countryName = (code) => (code ? regions.of(code) ?? code : "");
  const dates = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" });
  const edit = t("checkout.edit");

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Block title={t("checkout.review.shipping")} onEdit={() => onGo("address")} editLabel={edit}>
        <AddressBlock address={shipping} countryName={countryName} />
      </Block>

      <Block title={t("checkout.review.billing")} onEdit={() => onGo("address")} editLabel={edit}>
        {sameBilling ? <p>{t("checkout.billing.same")}</p> : <AddressBlock address={billing} countryName={countryName} />}
      </Block>

      <Block title={t("checkout.review.delivery")} onEdit={() => onGo("delivery")} editLabel={edit}>
        {zone ? (
          <>
            <p className="font-medium text-night">{zone.name}</p>
            <p>{t("cart.zone.eta", { from: dates.format(deliveryWindow.from), to: dates.format(deliveryWindow.to) })}</p>
            <p>{t("cart.shipping")} : {formatPrice(zone.fee)}</p>
          </>
        ) : (
          <p>{t("checkout.err.zone")}</p>
        )}
      </Block>

      <Block title={t("checkout.review.payment")} onEdit={() => onGo("payment")} editLabel={edit}>
        {method ? (
          <>
            <p className="font-medium text-night">{method.displayName}</p>
            <p>{t(`checkout.pay.kind.${method.kind}`)}</p>
          </>
        ) : (
          <p>{t("checkout.err.method")}</p>
        )}
      </Block>

      {(customerReference || note) && (
        <Block title={t("checkout.review.refs")} onEdit={() => onGo("review")} editLabel={edit}>
          {customerReference && <p>{t("checkout.reference")} : {customerReference}</p>}
          {note && <p>{t("cart.note.label")} : {note}</p>}
        </Block>
      )}
    </div>
  );
}
