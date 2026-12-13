import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { prefersReducedMotion } from "../../animation/gsapSetup.js";
import { fetchBrands, useAsync } from "../../lib/catalog.js";
import { Link } from "react-router-dom";

const SPEED = 0.04; // px par milliseconde (40 px/s)

/**
 * « Vos marques préférées » : les marques du catalogue (saisies au backoffice, avec logo) défilent en continu.
 * Le survol (ou le focus clavier) d'une marque l'agrandit et met le défilement en pause ; les flèches avancent
 * d'une page. La liste est doublée pour boucler sans saut ; la copie est cachée aux lecteurs d'écran.
 */
export default function BrandCarousel() {
  const { t, lang } = useI18n();
  const brands = (useAsync(fetchBrands, [lang]).data ?? []).filter((b) => b.logoUrl);
  const viewport = useRef(null);
  const paused = useRef(false);
  const loop = brands.length > 3 && !prefersReducedMotion();

  useEffect(() => {
    const el = viewport.current;
    if (!el || !loop) return undefined;
    let raf = 0;
    let last = performance.now();
    let pos = el.scrollLeft;
    const step = (now) => {
      const dt = Math.min(now - last, 64);
      last = now;
      if (paused.current || document.hidden) {
        pos = el.scrollLeft; // reprise depuis la position laissée par les flèches ou le doigt
      } else {
        const half = el.scrollWidth / 2;
        pos += dt * SPEED;
        if (pos >= half) pos -= half;
        el.scrollLeft = pos;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [loop, brands.length]);

  if (brands.length === 0) return null;

  const hold = (on) => () => { paused.current = on; };
  const release = () => setTimeout(() => { paused.current = false; }, 1500);

  const move = (dir) => {
    const el = viewport.current;
    if (!el) return;
    const half = el.scrollWidth / 2;
    // En boucle, on se replace sur la copie équivalente pour ne jamais buter sur un bord.
    if (loop && dir < 0 && el.scrollLeft < el.clientWidth) el.scrollLeft += half;
    if (loop && dir > 0 && el.scrollLeft >= half - el.clientWidth) el.scrollLeft -= half;
    paused.current = true;
    el.scrollBy({ left: dir * el.clientWidth * 0.75, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    release();
  };

  const items = loop ? [...brands, ...brands] : brands;
  const arrow = "flex h-11 w-11 items-center justify-center rounded-full bg-white text-night shadow-[0_2px_10px_rgba(0,0,0,0.12)] transition hover:shadow-[0_4px_14px_rgba(0,0,0,0.18)]";

  return (
    <section aria-labelledby="brands-title" className=" lg:px-17 px-4 bg-white py-8">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id="brands-title" className="text-h2 font-bold text-night">{t("store.brandsTitle")}</h2>
        <div className="hidden gap-3 sm:flex">
          <button type="button" aria-label={t("store.brandsPrev")} onClick={() => move(-1)} className={arrow}>
            <ChevronLeft size={22} strokeWidth={2.5} aria-hidden="true" />
          </button>
          <button type="button" aria-label={t("store.brandsNext")} onClick={() => move(1)} className={arrow}>
            <ChevronRight size={22} strokeWidth={2.5} aria-hidden="true" />
          </button>
        </div>
      </div>
      <ul
        ref={viewport}
        onMouseEnter={hold(true)}
        onMouseLeave={hold(false)}
        onFocus={hold(true)}
        onBlur={hold(false)}
        onTouchStart={hold(true)}
        onTouchEnd={release}
        className="flex gap-4 overflow-x-auto py-4 [scrollbar-width:none] sm:gap-6 [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]"
      >
        {items.map((brand, i) => {
          const copy = i >= brands.length;
          return (
            <li key={`${brand.id}-${copy ? "b" : "a"}`} aria-hidden={copy || undefined} className="w-32 shrink-0 sm:w-40 lg:w-[195px]">
              <Link
                to={`/category?brand=${encodeURIComponent(brand.name)}`}
                tabIndex={copy ? -1 : undefined}
                className="group flex flex-col items-center text-center outline-none"
              >
                <span className="flex aspect-square w-full items-center justify-center rounded-full bg-[#f2f2f2] transition-transform duration-300 ease-out group-hover:scale-110 group-focus-visible:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-link">
                  <img src={brand.logoUrl} alt="" loading="lazy" decoding="async" className="h-[62%] w-[78%] object-contain" />
                </span>
                <span className="mt-4 line-clamp-1 text-[15px] font-semibold text-night sm:text-lg">{brand.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
