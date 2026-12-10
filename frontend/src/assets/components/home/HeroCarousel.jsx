import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { prefersReducedMotion } from "../../animation/gsapSetup.js";
import { useI18n } from "../../i18n/i18nContext.js";

/**
 * Bandeau d'accueil : carrousel pleine largeur de lecture, une grande diapositive au centre et
 * un aperçu des diapositives voisines sur les côtés.
 *
 * Les diapositives sont les cartes saisies au backoffice (Contenu du site › Cartes du bandeau) :
 * photo, titre, texte, libellé et lien du bouton, couleur de fond. Rien n'est inventé ici — le
 * voile coloré reprend `bgColor`, et l'encre est choisie pour rester lisible (contraste AA).
 *
 * slides : [{ key, img, title, text, cta, to, external, bg, fg }]
 */
export default function HeroCarousel({ slides }) {
  const { t } = useI18n();
  const rail = useRef(null);
  const [index, setIndex] = useState(0);
  const [edge, setEdge] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const el = rail.current;
    if (!el || el.children.length === 0) return;
    const slide = el.children[0].getBoundingClientRect().width + 16;
    setIndex(Math.round(el.scrollLeft / slide));
    setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  }, []);

  useEffect(() => {
    measure();
    const el = rail.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, slides.length]);

  const behavior = prefersReducedMotion() ? "auto" : "smooth";
  const goTo = (i) => {
    const el = rail.current;
    if (!el || !el.children[i]) return;
    el.scrollTo({ left: el.children[i].offsetLeft - el.offsetLeft, behavior });
  };
  const step = (dir) => goTo(Math.min(slides.length - 1, Math.max(0, index + dir)));

  const onKeyDown = (e) => {
    const go = { ArrowRight: () => step(1), ArrowLeft: () => step(-1), Home: () => goTo(0), End: () => goTo(slides.length - 1) }[e.key];
    if (!go) return;
    e.preventDefault();
    go();
  };

  const arrow =
    "absolute top-1/2 z-10 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-night shadow-pop backdrop-blur transition duration-200 ease-out hover:bg-white md:flex";

  return (
    <div className="relative" data-guide="home-promos">
      {!edge.start && (
        <button type="button" onClick={() => step(-1)} aria-label={t("hero.prev")} className={`${arrow} left-3`}>
          <ChevronLeft size={24} aria-hidden="true" />
        </button>
      )}

      <ul
        ref={rail}
        tabIndex={0}
        aria-label={t("hero.carousel")}
        onScroll={measure}
        onKeyDown={onKeyDown}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-1 [scrollbar-width:none]"
      >
        {slides.map((s) => {
          const inner = (
            <>
              {s.img && <img src={s.img} alt="" className="absolute inset-0 h-full w-full object-cover" />}
              <span
                className="absolute inset-0"
                style={{ backgroundImage: `linear-gradient(95deg, ${s.bg} 0%, ${s.bg}f0 38%, ${s.bg}00 76%)` }}
                aria-hidden="true"
              />
              <span className="relative flex h-full max-w-[400px] flex-col justify-center p-7 sm:max-w-[440px] sm:p-10" style={{ color: s.fg }}>
                <span className="block text-h2 font-bold leading-tight sm:text-display">{s.title}</span>
                {s.text && <span className="mt-3 block text-body opacity-90">{s.text}</span>}
                <span className="mt-6 inline-flex min-h-[44px] w-fit items-center gap-2 rounded-full bg-white px-6 text-small font-bold text-night transition-transform duration-200 ease-out group-hover:translate-x-0.5">
                  {s.cta} <span aria-hidden="true">→</span>
                </span>
              </span>
            </>
          );
          const cls =
            "group relative block h-[320px] overflow-hidden rounded-panel shadow-card transition duration-200 ease-out hover:shadow-pop sm:h-[340px]";
          return (
            <li key={s.key} className="w-[86%] shrink-0 snap-center sm:w-[78%] lg:w-[72%]">
              {s.external
                ? <a href={s.to} target="_blank" rel="noopener noreferrer" className={cls}>{inner}</a>
                : <Link to={s.to} className={cls}>{inner}</Link>}
            </li>
          );
        })}
      </ul>

      {!edge.end && (
        <button type="button" onClick={() => step(1)} aria-label={t("hero.next")} className={`${arrow} right-3`}>
          <ChevronRight size={24} aria-hidden="true" />
        </button>
      )}

      {/* Pagination en points : indique la diapositive affichée et permet d'y aller directement. */}
      {slides.length > 1 && (
        <div className="mt-4 flex justify-center gap-2">
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              onClick={() => goTo(i)}
              aria-label={t("hero.goTo", { n: i + 1 })}
              aria-current={i === index ? "true" : undefined}
              className="flex h-11 w-5 items-center justify-center"
            >
              <span className={`block h-2 rounded-full transition-all duration-200 ease-out ${i === index ? "w-7 bg-night" : "w-2 bg-mist"}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
