import { AlertTriangle, Banknote, CreditCard, FileText, Smartphone, Truck } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { DIAL_CODE, amountOutOfRange, needsPayerPhone } from "../../lib/checkout.js";
import { field, fieldError, label } from "./ui.js";

const ICONS = {
  mobile_money: Smartphone,
  card: CreditCard,
  bank_transfer: Banknote,
  cash_on_delivery: Truck,
  deferred_invoice: FileText,
};

// Moyens de paiement RÉELLEMENT activés, tels que renvoyés par `GET /payment-methods`.
// Rien n'est ajouté à la liste : si l'API n'en renvoie aucun, la page le dit.
export default function PaymentMethodList({ methods, selected, onSelect, total, payerPhone, onPayerPhone, errors, state }) {
  const { t, formatPrice } = useI18n();

  if (state === "loading") return <p className="text-[13.5px] text-gray-500" role="status">{t("checkout.pay.loading")}</p>;
  if (state === "unavailable") {
    return (
      <p className="rounded-[8px] border border-amber-200 bg-amber-50 p-3.5 text-[13px] text-amber-900" role="alert">
        {t("checkout.err.unavailable")}
      </p>
    );
  }
  if (state === "error") return <p className="text-[13.5px] text-red-700" role="alert">{t("checkout.pay.error")}</p>;
  if (methods.length === 0) return <p className="text-[13.5px] text-gray-700" role="status">{t("checkout.pay.none")}</p>;

  const current = methods.find((m) => m.code === selected) ?? null;

  return (
    <div className="space-y-3">
      <ul className="space-y-2" role="radiogroup" aria-label={t("checkout.step.payment")}>
        {methods.map((method) => {
          const Icon = ICONS[method.kind] ?? CreditCard;
          const range = amountOutOfRange(method, total);
          const chosen = method.code === selected;
          return (
            <li key={method.code}>
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-[8px] border p-3 transition-colors ${
                  chosen ? "border-night bg-gray-50" : "border-gray-200 hover:bg-gray-50"
                } ${range ? "opacity-60" : ""}`}
              >
                <input
                  type="radio"
                  name="payment-method"
                  value={method.code}
                  checked={chosen}
                  disabled={Boolean(range)}
                  onChange={() => onSelect(method.code)}
                  className="mt-1 h-4 w-4 accent-night"
                />
                {method.logoUrl ? (
                  <img src={method.logoUrl} alt="" width="40" height="26" loading="lazy" className="mt-0.5 h-[26px] w-10 object-contain" />
                ) : (
                  <Icon size={20} className="mt-0.5 shrink-0 text-gray-600" aria-hidden="true" />
                )}
                <span className="min-w-0">
                  <span className="block text-[14px] font-medium text-night">{method.displayName}</span>
                  <span className="block text-[12.5px] text-gray-500">{t(`checkout.pay.kind.${method.kind}`)}</span>
                  {range && (
                    <span className="mt-1 flex items-center gap-1.5 text-[12.5px] text-red-700">
                      <AlertTriangle size={13} aria-hidden="true" />
                      {t(range.bound === "min" ? "checkout.err.amountMin" : "checkout.err.amountMax", { amount: formatPrice(range.amount) })}
                    </span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      {errors.method && !current && <p role="alert" className="text-[12.5px] text-red-700">{t(errors.method)}</p>}

      {needsPayerPhone(current) && (
        <div>
          <label htmlFor="payer-phone" className={label}>
            {t("checkout.pay.payerPhone")}<span className="text-red-500"> *</span>
          </label>
          <div className="flex">
            <span aria-hidden="true" className="flex shrink-0 items-center rounded-l-[8px] border border-r-0 border-gray-200 bg-gray-100 px-3 text-[14.5px] font-medium text-gray-700">
              {DIAL_CODE}
            </span>
            <input
              id="payer-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={payerPhone}
              onChange={(e) => onPayerPhone(e.target.value.replace(/\D/g, ""))}
              placeholder="0701234567"
              aria-invalid={errors.payerPhone ? true : undefined}
              aria-describedby={errors.payerPhone ? "payer-phone-err" : "payer-phone-hint"}
              className={`${field} rounded-l-none ${errors.payerPhone ? fieldError : ""}`}
            />
          </div>
          {errors.payerPhone ? (
            <p id="payer-phone-err" role="alert" className="mt-1 text-[12.5px] text-red-700">{t(errors.payerPhone)}</p>
          ) : (
            <p id="payer-phone-hint" className="mt-1 text-[12px] text-gray-500">{t("checkout.pay.payerPhoneHint")}</p>
          )}
        </div>
      )}
    </div>
  );
}
