import { useI18n } from "../../i18n/i18nContext.js";
import { fetchWeekSelections } from "../../lib/content.js";
import { useAsync } from "../../lib/catalog.js";
import { CardLink } from "./HeroSlider.jsx";

/**
 * « Nos sélections de la semaine » : grandes vignettes carrées (image + titre en surimpression) saisies au backoffice
 * (Contenu du site › Sélections de la semaine). Quatre au plus, dans l'ordre choisi ; rien n'est affiché sans sélection.
 */
export default function WeekSelections() {
  const { t, lang } = useI18n();
  const items = (useAsync(() => fetchWeekSelections().catch(() => []), [lang]).data ?? []).slice(0, 4);
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="selections-title" className="bg-white py-4 sm:py-8">
      <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
      <h2 id="selections-title" className="mb-6 text-h2 font-bold text-night">{t("store.selectionsTitle")}</h2>
      <ul className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
        {items.map((item) => {
          const body = (
            <>
              <img src={item.imageUrl} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105" />
              <span className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 via-black/25 to-transparent" aria-hidden="true" />
              <span className="absolute inset-x-0 bottom-0 p-4 text-lg font-bold leading-tight text-white sm:p-5 sm:text-2xl">{item.title}</span>
            </>
          );
          const box = "group relative block aspect-square overflow-hidden rounded-[10px] bg-mist";
          return (
            <li key={item.id}>
              {item.link ? <CardLink to={item.link} className={box}>{body}</CardLink> : <div className={box}>{body}</div>}
            </li>
          );
        })}
      </ul>
      </div>
    </section>
  );
}
