import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Coins, Headphones, Heart, Music2, TicketPercent, Truck } from "lucide-react";
import { Link } from "react-router-dom";
import Logo from "../Logo.jsx";
import { useI18n } from "../../i18n/i18nContext.js";
import { prefersReducedMotion } from "../../animation/gsapSetup.js";

const BENEFITS = [
  { key: "spotify", icon: Music2 },
  { key: "classpass", icon: Heart },
  { key: "discount", icon: TicketPercent },
  { key: "delivery", icon: Truck },
  { key: "offers", icon: Coins },
  { key: "support", icon: Headphones },
];

export default function JoyPlusSection() {
  const { t } = useI18n();
  const viewport = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  const updateEdges = useCallback(() => {
    const element = viewport.current;
    if (!element) return;
    setEdges({
      start: element.scrollLeft <= 1,
      end: element.scrollLeft + element.clientWidth >= element.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return undefined;
    updateEdges();
    element.addEventListener("scroll", updateEdges, { passive: true });
    const observer = new ResizeObserver(updateEdges);
    observer.observe(element);
    return () => {
      element.removeEventListener("scroll", updateEdges);
      observer.disconnect();
    };
  }, [updateEdges]);

  const move = (direction) => {
    const element = viewport.current;
    if (!element) return;
    element.scrollBy({
      left: direction * element.clientWidth * 0.8,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  };

  const arrowClass = "flex h-12 w-12 items-center justify-center rounded-full bg-white text-night shadow-[0_2px_10px_rgba(0,0,0,0.12)] transition hover:shadow-[0_4px_14px_rgba(0,0,0,0.18)] disabled:cursor-not-allowed disabled:text-gray-400 disabled:opacity-60";

  return (
    <section aria-labelledby="home-benefits-title" className="relative my-0 bg-sky-100 py-10 sm:py-12 lg:py-14">
      <div className="absolute right-4 top-4 z-10 flex gap-3 sm:right-6 lg:right-8">
        <button type="button" aria-label={t("homeBenefits.previous")} onClick={() => move(-1)} disabled={edges.start} className={arrowClass}>
          <ChevronLeft size={23} strokeWidth={2.5} aria-hidden="true" />
        </button>
        <button type="button" aria-label={t("homeBenefits.next")} onClick={() => move(1)} disabled={edges.end} className={arrowClass}>
          <ChevronRight size={23} strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>

      <div className="mx-auto max-w-[1920px] px-4 sm:px-6 lg:px-9">
        <header className="mb-7 text-center sm:mb-8">
          <h2 id="home-benefits-title">
            <Logo className="mx-auto" tone="dark" />
          </h2>
          <p className="mt-2 text-base font-medium text-night sm:text-lg">{t("hero.eyebrow")}</p>
        </header>

        <ul
          ref={viewport}
          aria-label={t("homeBenefits.list")}
          className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [scrollbar-width:none] sm:gap-5 [&::-webkit-scrollbar]:hidden"
        >
          {BENEFITS.map(({ key, icon: Icon }) => (
            <li key={key} className="w-[82vw] max-w-[360px] shrink-0 snap-start sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)] 2xl:w-[calc((100%-5rem)/5)]">
              <article className="relative h-[204px] overflow-hidden rounded-xl bg-white px-5 py-5 sm:px-7 sm:py-6">
                <h3 className="max-w-[94%] text-lg font-extrabold leading-snug text-black sm:text-xl">{t(`homeBenefits.card.${key}`)}</h3>
                {key === "spotify" && <p className="mt-1 max-w-[88%] text-sm font-medium leading-5 text-gray-600">{t("homeBenefits.spotifyNote")}</p>}
                <Icon className="absolute bottom-4 right-4 h-[68px] w-[68px] text-sky-200 sm:bottom-3 sm:right-4 sm:h-[82px] sm:w-[82px]" strokeWidth={2.3} aria-hidden="true" />
              </article>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex justify-center sm:mt-6">
          <Link to="/category" className="inline-flex min-h-[60px] w-full max-w-[512px] items-center justify-center rounded-md bg-[#171717] px-6 text-lg font-semibold text-white transition hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700">
            {t("homeBenefits.catalog")}
          </Link>
        </div>
      </div>
    </section>
  );
}
