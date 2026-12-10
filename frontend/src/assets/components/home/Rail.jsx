import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { prefersReducedMotion } from "../../animation/gsapSetup.js";
import { useI18n } from "../../i18n/i18nContext.js";

/**
 * Rail horizontal commun aux carrousels de l'accueil.
 *
 * - doigt : défilement natif avec aimantation ;
 * - souris : flèches rondes, masquées dès qu'on est au bout (et entièrement sur petit écran) ;
 * - clavier : la liste se prend le focus, ← → avancent d'un écran, Origine / Fin vont aux extrémités ;
 * - « animations réduites » : le défilement devient instantané au lieu d'être filé.
 */
export default function Rail({ label, children, className = "", gap = "gap-4" }) {
  const rail = useRef(null);
  const { t } = useI18n();
  const [edge, setEdge] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = rail.current;
    if (!el) return;
    setEdge({
      start: el.scrollLeft < 8,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8,
    });
  }, []);

  useEffect(() => {
    measure();
    const el = rail.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, children]);

  const behavior = prefersReducedMotion() ? "auto" : "smooth";
  const scroll = (dir) => {
    const el = rail.current;
    if (el) el.scrollBy({ left: dir * Math.max(280, el.clientWidth * 0.8), behavior });
  };
  const toEdge = (end) => {
    const el = rail.current;
    if (el) el.scrollTo({ left: end ? el.scrollWidth : 0, behavior });
  };

  const onKeyDown = (e) => {
    const keys = { ArrowRight: () => scroll(1), ArrowLeft: () => scroll(-1), Home: () => toEdge(false), End: () => toEdge(true) };
    const run = keys[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  };

  const arrow =
    "absolute top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-mist bg-white text-night shadow-sm transition duration-200 ease-out hover:border-night hover:shadow-pop md:flex";

  return (
    <div className={`relative ${className}`}>
      {!edge.start && (
        <button type="button" className={`${arrow} -left-4`} onClick={() => scroll(-1)} aria-label={t("hero.prev")}>
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
      )}
      <ul
        ref={rail}
        tabIndex={0}
        role="list"
        aria-label={label}
        onScroll={measure}
        onKeyDown={onKeyDown}
        className={`flex snap-x snap-mandatory overflow-x-auto scroll-smooth px-1 pb-3 [scrollbar-width:none] ${gap}`}
      >
        {children}
      </ul>
      {!edge.end && (
        <button type="button" className={`${arrow} -right-4`} onClick={() => scroll(1)} aria-label={t("hero.next")}>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
