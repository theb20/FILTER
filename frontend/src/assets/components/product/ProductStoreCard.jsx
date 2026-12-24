import { BadgeCheck, Store } from "lucide-react";
import { Link } from "react-router-dom";
import Logo from "../Logo.jsx";
import { useI18n } from "../../i18n/i18nContext.js";
import { useSite } from "../../store/siteStore.js";

export default function ProductStoreCard() {
  const site = useSite();
  const { t } = useI18n();
  const name = site.name || "Expertises Services";

  return (
    <section aria-label={name} className="border-b border-gray-200 py-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex h-[88px] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-black">
          {site.logoUrl ? (
            <Link to="/" aria-label={`${name}, accueil`} className="flex h-full w-full items-center justify-center p-2">
              <img src={site.logoUrl} alt={name} className="max-h-full max-w-full object-contain" />
            </Link>
          ) : <Logo compact className="mx-auto" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-night">{name}</h2>
            <span className="inline-flex items-center gap-1 rounded-sm bg-night px-1.5 py-0.5 text-xs font-semibold text-white">
              <BadgeCheck size={13} aria-hidden="true" />{t("pd.store.official")}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/" className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 text-sm font-semibold text-night transition hover:bg-gray-50">
              <Store size={16} aria-hidden="true" />{t("pd.store.visit")}
            </Link>
            <Link to="/category" className="inline-flex min-h-9 items-center justify-center rounded-md bg-gray-100 px-5 text-sm font-semibold text-night transition hover:bg-gray-200">
              {t("footer.allProducts")}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
