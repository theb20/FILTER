import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ClipboardList, Factory, Search, Sparkles, ThumbsUp, TicketPercent } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { prefersReducedMotion } from "../../animation/gsapSetup.js";
import { CardLink } from "./HeroSlider.jsx";

const DEFAULT_SHORTCUTS = [
  { key: "offers", to: "/#offers", icon: TicketPercent, color: "#f97316" },
  { key: "quote", to: "/quote", icon: ClipboardList, color: "#dc3d32" },
  { key: "brands", to: "/brands", icon: Factory, color: "#54b85e" },
  { key: "catalog", to: "/category", icon: Search, color: "#14a9bf" },
  { key: "latest", to: "/#latest-title", icon: Sparkles, color: "#7c3aed" },
  { key: "reviews", to: "/#reviews", icon: ThumbsUp, color: "#c94bd9" },
];
const SHORTCUT_STYLES = Object.fromEntries(
  DEFAULT_SHORTCUTS.map(({ key, icon, color }) => [key, { icon, color }]),
);

export default function QuickLinkCarousel({ items }) {
  const { t } = useI18n();
  const viewport = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const shortcuts = items.length
    ? items.map((item) => {
      const style = SHORTCUT_STYLES[item.key];
      return {
        ...item,
        ...style,
        color: item.textColor || style?.color,
        to: item.link || "/category",
      };
    })
    : DEFAULT_SHORTCUTS.map((item) => ({ ...item, title: t(`quick.${item.key}`) }));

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
  }, [shortcuts.length, updateEdges]);

  const move = (direction) => {
    const element = viewport.current;
    if (!element) return;
    element.scrollBy({ left: direction * element.clientWidth * 0.75, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  return (
    <section aria-labelledby="quick-links-title" className="mt-6 py-4 bg-white backdrop-blur-sm">
      <h2 id="quick-links-title" className="sr-only">{t("quick.title")}</h2>
      <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <div className="mb-4 hidden lg:flex flex justify-end gap-3">
          <button
            type="button"
            aria-label={t("quick.previous")}
            onClick={() => move(-1)}
            disabled={edges.start}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-night shadow-md transition hover:-translate-y-0.5 hover:shadow-lg disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:translate-y-0"
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={t("quick.next")}
            onClick={() => move(1)}
            disabled={edges.end}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-night shadow-md transition hover:-translate-y-0.5 hover:shadow-lg disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:translate-y-0"
          >
            <ArrowRight size={20} aria-hidden="true" />
          </button>
        </div>
        <ul
          ref={viewport}
          aria-label={t("quick.title")}
          className="flex snap-x snap-mandatory gap-6 overflow-x-auto pb-2 [scrollbar-width:none]"
        >
          {shortcuts.map((shortcut) => {
            const Icon = shortcut.icon;
            return (
              <li key={shortcut.id ?? shortcut.key} className="w-36 shrink-0 snap-start sm:w-44 lg:w-[200px] ">
                <CardLink to={shortcut.to} className="group flex flex-col items-center text-center">
                  <span className="flex aspect-square bg-gray-200/50  w-32 h-32 items-center justify-center rounded-full bg-[#f4f5f9] transition-transform group-hover:scale-[1.03] sm:w-40 lg:w-[150px] lg:h-[150px]">
                    {Icon
                      ? <Icon size={56} strokeWidth={2.8} color={shortcut.color} aria-hidden="true" />
                      : shortcut.imageUrl && <img src={shortcut.imageUrl} alt="" className="h-6 w-6 object-contain sm:h-20 sm:w-20 lg:h-[56px] lg:w-auto" />}
                  </span>
                  <span className="mt-3 line-clamp-2 text-[15px] font-semibold leading-5 text-night sm:mt-4 sm:text-base">
                    {shortcut.title}
                  </span>
                </CardLink>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
