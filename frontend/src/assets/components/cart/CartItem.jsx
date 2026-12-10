import { Link } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import LineArt from "../LineArt.jsx";
import QtyStepper from "./QtyStepper.jsx";
import { productPath } from "../../lib/seo.js";
import { useI18n } from "../../i18n/i18nContext.js";

// Actions sous la ligne, séparées par un filet vertical.
const action = "text-[13px] text-link underline-offset-2 hover:underline hover:text-brand-red focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night";
// Filet entre deux actions. Masqué sur petit écran : quand la ligne passe à la ligne, un filet orphelin traînerait.
const Sep = () => <span aria-hidden="true" className="hidden text-gray-300 sm:inline">|</span>;

/**
 * Ligne du panier. Affichage seul : `line` vient de lib/cartLines.buildLine, remises et totaux déjà calculés.
 * Disposition de panier marchand : visuel à gauche, informations au centre, prix aligné à droite.
 */
export default function CartItem({ line, onQuantity, onRemove, onSaveForLater }) {
  const { t, formatPrice } = useI18n();
  const name = line.name;
  const to = productPath(line);
  const compat = line.compat.join(", ");
  const inStock = line.status === "in" || line.status === "low";

  return (
    <li className="border-b border-gray-200 py-4 last:border-b-0">
      <div className="flex gap-4">
        <Link to={to} aria-label={name}
          className="flex h-[110px] w-[110px] shrink-0 items-center justify-center rounded-[6px] bg-gray-50 sm:h-[150px] sm:w-[150px]">
          {line.image ? <img src={line.image} alt="" className="h-full w-full object-contain p-2" /> : <LineArt stroke="#9ca3af" className="h-20" />}
        </Link>

        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:gap-4">
          <div className="min-w-0 flex-1">
            <Link to={to} className="text-[17px] font-medium leading-snug text-link underline-offset-2 hover:underline hover:text-brand-red sm:text-[18px]">{name}</Link>

            <p className={`mt-1 text-[13px] font-medium ${inStock ? "text-green-700" : "text-gray-700"}`}>
              {line.status === "out" ? t("cart.stock.out")
                : line.status === "made" ? t("stock.madeToOrder")
                : inStock ? t("cart.stock.in") : t("cart.stock.request")}
              {line.leadTimeDays ? <span className="font-normal text-gray-600"> · {t("stock.leadTime", { n: line.leadTimeDays })}</span> : null}
            </p>

            <p className="mt-0.5 text-[12.5px] text-gray-600">
              {[line.brand, line.reference && `${t("list.ref")} ${line.reference}`].filter(Boolean).join(" · ")}
            </p>

            {line.specs.length > 0 && (
              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[12.5px] text-gray-600">
                {line.specs.map((s) => <li key={s.label}><span className="text-gray-500">{s.label} :</span> {s.value}</li>)}
              </ul>
            )}
            {compat && <p className="mt-0.5 text-[12.5px] text-gray-600">{t("cart.compat", { list: compat })}</p>}

            {line.status === "out" && (
              <p role="alert" className="mt-2 flex items-start gap-2 rounded-[6px] bg-red-50 p-2 text-[12.5px] text-red-800">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {t("cart.alert.out")}
              </p>
            )}
            {line.priceChanged && (
              <p role="status" className="mt-2 flex items-start gap-2 rounded-[6px] bg-info p-2 text-[12.5px]">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                {t("cart.alert.price", { old: formatPrice(line.priceAtAdd), new: formatPrice(line.price) })}
              </p>
            )}

            {/* Quantité, puis les actions de la ligne. */}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <QtyStepper value={line.quantity} max={Math.max(1, line.stock)} name={name} onChange={onQuantity} />
              <Sep />
              <button type="button" onClick={onRemove} aria-label={t("cart.remove", { name })} className={action}>{t("cart.removeShort")}</button>
              <Sep />
              <button type="button" onClick={onSaveForLater} className={action}>{t("cart.saveLater")}</button>
            </div>

            {/* Remise par volume : acquise, ou à atteindre. */}
            {!line.onQuote && (line.percent > 0 ? (
              <p className="mt-2 text-[12.5px] font-medium text-green-700">
                {t("cart.discount.applied", { percent: line.percent })} · {t("cart.discount.saved", { amount: formatPrice(line.savings) })}
              </p>
            ) : line.nextTier && (
              <p className="mt-2 text-[12.5px] text-gray-600">{t("cart.discount.hint", { percent: line.nextTier.percent, qty: line.nextTier.minQty })}</p>
            ))}
          </div>

          {/* Prix de la ligne, aligné à droite sous l'en-tête « Prix ». */}
          <div className="shrink-0 sm:w-[150px] sm:text-right">
            {line.onQuote ? (
              <>
                <p className="text-[17px] font-bold text-night">{t("price.onQuote")}</p>
                <p className="mt-0.5 text-[12px] text-gray-600">{t("cart.quoteOnly")}</p>
              </>
            ) : (
              <>
                <p className="text-[17px] font-bold text-night sm:text-[18px]">{formatPrice(line.total)}</p>
                <p className="mt-0.5 text-[12px] text-gray-600">
                  {line.percent > 0 && <s className="mr-1 whitespace-nowrap text-gray-400">{formatPrice(line.price)}</s>}
                  <span className="whitespace-nowrap">{t("cart.unitEach", { price: formatPrice(line.unit) })}</span>
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}
