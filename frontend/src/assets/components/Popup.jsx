import { useEffect, useState } from "react";
import { Bell, CircleAlert, Headset, Mail, Smartphone, X } from "lucide-react";
import { useI18n } from "../i18n/i18nContext.js";
import { fetchHeroCards } from "../lib/content.js";
import { CardLink } from "./storefront/HeroSlider.jsx";

export default function Popup() {
  const { lang, t } = useI18n();
  const [actions, setActions] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const defaultActions = [
    { id: "default-download", title: t("floating.default.download"), text: t("floating.default.downloadText"), Icon: Smartphone },
    { id: "default-notifications", title: t("floating.default.notifications"), text: t("floating.default.notificationsText"), eyebrow: "new", Icon: Bell },
    { id: "default-support", title: t("floating.default.support"), text: t("floating.default.supportText"), cta: t("floating.default.contactCta"), link: "/contact", Icon: Headset },
    { id: "default-reviews", title: t("floating.default.reviews"), text: t("floating.default.reviewsText"), cta: t("floating.default.reviewsCta"), link: "/#reviews", eyebrow: "new", Icon: Mail },
    { id: "default-feedback", title: t("floating.default.feedback"), text: t("floating.default.feedbackText"), cta: t("floating.default.contactCta"), link: "/contact", Icon: CircleAlert },
  ];
  const visibleActions = actions?.length ? actions : defaultActions;
  const active = visibleActions.find((action) => action.id === activeId);

  useEffect(() => {
    let current = true;
    fetchHeroCards()
      .then((cards) => {
        if (current) setActions(cards.filter((card) => card.placement === "floating"));
      })
      .catch((error) => {
        console.error("Unable to load floating actions", error);
        if (current) setActions([]);
      });

    return () => {
      current = false;
    };
  }, [lang]);

  useEffect(() => {
    if (!active) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setActiveId(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [active]);

  return (
    <div className="hidden lg:block">
      {active && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-[1090] cursor-default bg-black/20"
            aria-label={t("floating.close")}
            onClick={() => setActiveId(null)}
          />
          <section
            id={`floating-popup-${active.id}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`floating-popup-title-${active.id}`}
            className="fixed right-[4.75rem] top-1/2 z-[1101] max-h-[75vh] -translate-y-1/2 overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            style={{
              width: "min(22rem, calc(100vw - 6rem))",
              backgroundColor: active.bgColor || undefined,
              color: active.textColor || undefined,
            }}
          >
            <button
              type="button"
              onClick={() => setActiveId(null)}
              aria-label={t("floating.close")}
              autoFocus
              className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/5 hover:bg-black/10"
            >
              <X size={18} aria-hidden="true" />
            </button>
            <h2 id={`floating-popup-title-${active.id}`} className="pr-10 text-lg font-bold">
              {active.title}
            </h2>
            {active.text && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed">{active.text}</p>}
            {active.link && active.cta && (
              <CardLink
                to={active.link}
                onClick={() => setActiveId(null)}
                className="mt-5 inline-flex min-h-10 items-center rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-night"
              >
                {active.cta}
              </CardLink>
            )}
          </section>
        </>
      )}

      <nav
        aria-label={t("floating.rail")}
        className="fixed right-0 bottom-6 z-[1100] flex max-h-[80vh] py-4 w-auto translate-y-0 flex-col gap-1 overflow-y-auto"
      >
        {visibleActions.map((action) => {
          const Icon = action.Icon;
          return (
            <button
              key={action.id}
              type="button"
              aria-label={action.title}
              aria-haspopup="dialog"
              aria-expanded={activeId === action.id}
              onClick={() => setActiveId((id) => (id === action.id ? null : action.id))}
              className="relative flex min-h-4 w-17 flex-col items-center justify-center gap-1 border border-gray-300/70 border-r-0 rounded-l-[5px] bg-white  py-1 text-center text-base font-medium leading-6 text-[#171717] gap-0 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
            >
              {action.imageUrl
                ? <img src={action.imageUrl} alt="" className="h-10 w-10 shrink-0 object-contain" />
                : Icon && <Icon size={20} strokeWidth={2} aria-hidden="true" />}
              {action.eyebrow && (
                <span className="absolute right-6 top-1 h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
              )}
              <span className="line-clamp-2 text-[8px] leading-[20px]">{action.title}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
