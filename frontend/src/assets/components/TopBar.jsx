import { Link } from "react-router-dom";
import { useNotify } from "../configurations/notificationContext.js";
import { useI18n } from "../i18n/i18nContext.js";
import { useCommerce, useSite } from "../store/siteStore.js";
import { useAuth } from "../store/authStore.js";
import LanguageSwitcher from "./LanguageSwitcher.jsx";
import AccountMenu from "./AccountMenu.jsx";

// Premier étage de l'en-tête : bande utilitaire fine (34 px). À gauche la promesse de livraison,
// à droite les réglages (avis, langue, devise) et le compte. Masquée sur mobile, où ces réglages
// sont repris dans le menu.
export default function TopBar() {
  const notify = useNotify();
  const { t, formatPrice, currency, setCurrency, currencies } = useI18n();
  const SITE = useSite();
  const { freeShippingThreshold, zones } = useCommerce();
  const user = useAuth((a) => a.user);
  const authStatus = useAuth((a) => a.status);
  const hasFreeShippingOffer = freeShippingThreshold !== null && zones.some((zone) => zone.freeEligible);

  const sep = <span aria-hidden="true" className="h-3.5 w-px bg-mist" />;

  return (
    <div className="hidden border-b border-mist bg-white text-small text-slate lg:block">
      <div className="mx-auto flex h-9 max-w-reading items-center justify-between gap-4 px-4 md:px-6 lg:px-10 xl:px-16">
        <p className="flex items-center gap-x-1.5">
          <Link to="/basket" className="font-semibold text-link transition-colors hover:text-night hover:underline">
            {hasFreeShippingOffer
              ? <><strong className="text-night">{t("topbar.free")}</strong> {t("topbar.over", { amount: formatPrice(freeShippingThreshold) })}</>
              : t("topbar.shippingOptions")}
          </Link>
          {!user && authStatus !== "unknown" && (
            <>
              <span aria-hidden="true" className="mx-1 h-3.5 w-px bg-mist" />
              <Link to="/sign" className="transition-colors hover:text-night hover:underline">{t("footer.signup")}</Link>
            </>
          )}
        </p>

        <div className="flex items-center gap-x-3.5">
          <button type="button" onClick={() => notify(t("demo.notice"), "demo")} className="transition-colors hover:text-night">
            {t("topbar.chat")}
          </button>
          {sep}
          {SITE.reviewsUrl ? (
            <a href={SITE.reviewsUrl} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-night">
              {t("topbar.reviews")} <span className="font-semibold text-trust">Trustpilot</span>
            </a>
          ) : (
            <Link to="/#reviews" className="transition-colors hover:text-night">{t("home.reviews.button")}</Link>
          )}
          {sep}
          {user && <><AccountMenu user={user} tone="dark" />{sep}</>}
          <LanguageSwitcher tone="dark" />
          {sep}
          <label data-guide="currency">
            <span className="sr-only">{t("currency.label")}</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="cursor-pointer bg-transparent font-medium text-slate transition-colors hover:text-night"
            >
              {currencies.map((c) => <option key={c} value={c}>{t(`currency.${c}`)}</option>)}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}
