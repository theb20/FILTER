import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { heroWindow } from "../../lib/storefront.js";

/** Lien interne (routeur) ou externe (nouvel onglet) selon l'adresse saisie au backoffice. */
export function CardLink({ to, className, style, onClick, children }) {
  if (/^https?:\/\//.test(to)) return <a href={to} target="_blank" rel="noopener noreferrer" className={className} style={style} onClick={onClick}>{children}</a>;
  return <Link to={to || "/"} className={className} style={style} onClick={onClick}>{children}</Link>;
}

/**
 * Mosaïque hero : la carte sélectionnée est mise en avant, suivie de six vignettes.
 * Les flèches changent la carte principale selon l'ordre défini dans le backoffice.
 */
export default function HeroSlider({ slides }) {
  const { t } = useI18n();
  const [index, setIndex] = useState(0);
  const count = slides.length;
  const current = count ? Math.min(index, count - 1) : 0;
  const visible = heroWindow(slides, current);
  if (count === 0) return null;

  const step = (direction) => setIndex((i) => Math.min(count - 1, Math.max(0, i + direction)));

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t("store.featured")}
      className="relative"
      data-guide="home-promos"
    >
      <ul className="grid grid-cols-2 gap-2 sm:gap-3 lg:aspect-[2.5/1] lg:grid-cols-5 lg:grid-rows-2">
        {visible.map((s, position) => {
          const featured = position === 0;
          return (
            <li
              key={s.key}
              className={`min-w-0  overflow-hidden rounded-xl sm:rounded-2xl ${featured ? "col-span-2 min-h-[300px] sm:min-h-[380px] lg:row-span-2 lg:min-h-0" : "min-h-[180px] sm:min-h-[220px] lg:min-h-0"}`}
            >
              <CardLink
                to={s.to}
                className="group relative flex h-full min-h-[inherit] overflow-hidden focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-night"
                style={{ backgroundColor: s.bg }}
              >
                {s.img && (
                  <img
                    src={s.img}
                    alt=""
                    loading={position < 3 ? "eager" : "lazy"}
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                )}
                <span
                  className="absolute inset-0"
                  style={{ backgroundImage: `linear-gradient(to top, ${s.bg}f2 0%, ${s.bg}a8 34%, ${s.bg}00 78%)` }}
                  aria-hidden="true"
                />
                <span
                  className={`relative mt-auto flex w-full flex-col justify-end ${featured ? "p-5 sm:p-8 lg:p-10" : "p-3 sm:p-4"}`}
                  style={{ color: s.fg }}
                >
                  {s.eyebrow && <span className={`mb-1 font-bold uppercase tracking-wide opacity-85 ${featured ? "text-xs" : "text-[10px]"}`}>{s.eyebrow}</span>}
                  <span className={`font-bold leading-tight ${featured ? "text-[28px] sm:text-[38px] lg:text-[42px]" : "text-[15px] sm:text-[17px]"}`}>
                    {s.title}
                  </span>
                  {s.text && (
                    <span className={`mt-1 line-clamp-2 opacity-90 ${featured ? "text-sm sm:mt-2 sm:text-lg" : "text-[12px] sm:text-sm"}`}>
                      {s.text}
                    </span>
                  )}
                  {featured && (
                    <span className="mt-4 inline-flex min-h-11 w-fit items-center gap-2 rounded-[4px] bg-white px-5 text-sm font-bold text-night transition-colors group-hover:bg-gray-100 sm:mt-6">
                      {s.cta || t("hero.sc.go")} <span aria-hidden="true">→</span>
                    </span>
                  )}
                </span>
              </CardLink>
            </li>
          );
        })}
      </ul>

      {count > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={current === 0}
            aria-label={t("hero.prev")}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-night shadow-md transition hover:-translate-y-0.5 hover:shadow-lg disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:translate-y-0"
          >
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <div
            role="progressbar"
            aria-label={t("store.featured")}
            aria-valuemin={1}
            aria-valuemax={count}
            aria-valuenow={current + 1}
            className="h-[6px] w-24 overflow-hidden rounded-full bg-[#c4c4c4]"
          >
            <span className="block h-full rounded-full bg-[#55585f] transition-[width] duration-300" style={{ width: `${((current + 1) / count) * 100}%` }} />
          </div>
          <button
            type="button"
            onClick={() => step(1)}
            disabled={current === count - 1}
            aria-label={t("hero.next")}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-night shadow-md transition hover:-translate-y-0.5 hover:shadow-lg disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:translate-y-0"
          >
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
