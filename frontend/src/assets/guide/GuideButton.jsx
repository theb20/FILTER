import { CircleHelp } from "lucide-react";
import { useGuide } from "./guideContext.js";
import { useI18n } from "../i18n/i18nContext.js";

/** « Découvrir cette section » : visible seulement si le guide est activé et que la page a une visite.
 *  `round` : pastille ronde de la bande bleue de l'en-tête. */
export default function GuideButton({ className = "", round = false }) {
  const { t } = useI18n();
  const { prefs, current, active, start } = useGuide();
  if (!prefs.enabled || !current) return null;
  return (
    <button
      type="button"
      data-guide="guide-help"
      onClick={() => start(current.id)}
      disabled={Boolean(active)}
      aria-label={t("guide.ui.discover")}
      title={t("guide.ui.discover")}
      className={round
        ? `relative hidden h-11 w-11 items-center justify-center rounded-full bg-white text-night shadow-sm transition-transform hover:-translate-y-0.5 hover:text-link disabled:opacity-50 sm:flex ${className}`
        : `flex items-center gap-2 text-sm text-white transition-colors hover:text-action disabled:opacity-50 ${className}`}
    >
      <span className="relative">
        <CircleHelp size={round ? 21 : 20} aria-hidden="true" />
        {!prefs.seen.includes(current.id) && <span className={`absolute -right-1 -top-1 h-2 w-2 rounded-full ${round ? "bg-link ring-2 ring-white" : "bg-action ring-2 ring-night"}`} aria-hidden="true" />}
      </span>
      {!round && <span className="hidden xl:inline">{t("guide.ui.discover")}</span>}
    </button>
  );
}
