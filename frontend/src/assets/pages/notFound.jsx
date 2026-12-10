import { Link } from "react-router-dom";
import { ArrowLeft, LifeBuoy, Search } from "lucide-react";
import { useI18n } from "../i18n/i18nContext.js";
import { usePrivatePage } from "../lib/seo.js";
import UnplugArt from "../components/notFound/UnplugArt.jsx";

// Adresse inconnue : l'hébergement répond 200 (application monopage), la page se déclare donc non indexable.
// Mise en page : grande carte claire, code d'erreur en très gros, titre dont le dernier mot est surligné,
// et l'illustration des connecteurs débranchés à droite.
export default function NotFound() {
  const { t } = useI18n();
  usePrivatePage(t("meta.notFound"));

  return (
    <main className="mx-auto mt-2.5 w-full max-w-[1400px] px-2.5 pb-10">
      <div className="relative overflow-hidden rounded-[28px] bg-page px-6 py-14 sm:px-10 sm:py-20 lg:px-16">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
          <div className="min-w-0">
            <p className="text-[84px] font-bold leading-[0.9] tracking-[-0.04em] text-night sm:text-[120px] lg:text-[150px]">
              {t("notFound.code")}
            </p>

            <h1 className="mt-5 text-[30px] font-bold leading-[1.15] tracking-[-0.02em] text-night sm:text-[42px]">
              {t("notFound.lead")}{" "}
              <span className="box-decoration-clone bg-action px-2 py-0.5">{t("notFound.leadAccent")}</span>
            </h1>

            <p className="mt-5 max-w-[460px] text-[14.5px] leading-7 text-gray-600">{t("notFound.text")}</p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/"
                className="inline-flex items-center gap-2 rounded-[10px] bg-night px-6 py-3.5 text-[14.5px] font-semibold text-white transition-colors hover:bg-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night"
              >
                <ArrowLeft size={16} aria-hidden="true" />
                {t("notFound.home")}
              </Link>

              <Link
                to="/category"
                className="inline-flex items-center gap-2 rounded-[10px] border border-gray-300 bg-white px-6 py-3.5 text-[14.5px] font-semibold text-night transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night"
              >
                <Search size={16} aria-hidden="true" />
                {t("notFound.browse")}
              </Link>
            </div>

            <p className="mt-6 flex items-center gap-2 text-[13px] text-gray-500">
              <LifeBuoy size={15} aria-hidden="true" />
              {t("notFound.help")}{" "}
              <Link to="/contact" className="font-medium text-link hover:underline">{t("notFound.contact")}</Link>
            </p>
          </div>

          <UnplugArt className="max-w-[460px]" />
        </div>
      </div>
    </main>
  );
}
