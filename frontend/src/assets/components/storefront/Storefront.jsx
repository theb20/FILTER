import { useI18n } from "../../i18n/i18nContext.js";
import { useSite } from "../../store/siteStore.js";
import { useAuth } from "../../store/authStore.js";
import { useAsync } from "../../lib/catalog.js";
import { fetchHeroCards } from "../../lib/content.js";
import { splitHeroCards } from "../../lib/storefront.js";
import { cardColors } from "../home/Hero.jsx";
import { Container } from "../home/HomeSection.jsx";
import HeroSlider from "./HeroSlider.jsx";
import { BrandStrip, CouponBanner, FeatureList, PromoBanner } from "./Banners.jsx";
import { DealOfWeek, LatestDeals } from "./Deals.jsx";
import { LatestGrid, SpotlightSection } from "./Sections.jsx";
import { useStorefront } from "./useStorefront.js";
import QuickLinkCarousel from "./QuickLinkCarousel.jsx";

/** Carte du backoffice → diapositive / bannière affichable (couleurs lisibles garanties par `cardColors`). */
const toCard = (c, t) => ({
  key: c.id, eyebrow: c.eyebrow || "", title: c.title, text: c.text || "", cta: c.cta || t("hero.sc.go"),
  to: c.link || "/", img: c.imageUrl, ...cardColors(c.bgColor, c.textColor),
});

/** Cartes de secours tant qu'aucune carte de mosaïque n'est publiée. */
function useDefaultSlides() {
  const { t } = useI18n();
  const SITE = useSite();
  const user = useAuth((a) => a.user);
  const wa = SITE.phone ? `https://wa.me/${SITE.phone.replace(/\D/g, "")}` : "";
  return [
    { key: "find", to: "/category", img: "/img/background/bg_card_1.png", bg: "#3d44e0" },
    { key: "quote", to: "/quote", img: "/img/background/bg_card_4.png", bg: "#b23a31" },
    { key: "refs", to: "/category", img: "/img/background/bg_card_6.png", bg: "#CDE6F3" },
    { key: user ? "account" : "signin", to: user ? "/profil" : "/sign", img: "/img/background/bg_sign.webp", bg: "#1f6b45" },
    { key: "team", to: wa || "/contact", img: "/img/background/bg_card_9.png", bg: "#0F1A2D" },
    { key: "browse", to: "/category", img: "/img/background/bg_card_2.png", bg: "#157077" },
    { key: "brands", to: "/brands", img: "/img/background/bg_card_3.png", bg: "#ece8da" },
  ].map((c) => ({ ...c, ...cardColors(c.bg), eyebrow: "", title: t(`hero.sc.${c.key}.t`), text: t(`hero.sc.${c.key}.d`), cta: t("hero.sc.go") }));
}

/**
 * Haut de l'accueil, mise en page « boutique » :
 *  - mosaïque hero ;
 *  - raccourcis circulaires de la deuxième section ;
 *  - bandeau des marques ;
 *  - bloc 2 : colonne de gauche (engagements, bannière verticale, offre de la semaine) et contenu (paire de bannières,
 *    nouveautés, bannière large, bonnes affaires, coupon, rayon mis en avant).
 * Tout vient du backoffice ; les accès rapides remplacent la mosaïque tant qu'aucune carte n'est publiée.
 */
export default function Storefront({ tree, logos, home }) {
  const { t, lang } = useI18n();
  const store = useStorefront();
  const cards = splitHeroCards(useAsync(() => fetchHeroCards().catch(() => []), [lang]).data ?? []);
  const defaults = useDefaultSlides();
  const slides = cards.hero.length > 0 ? cards.hero.map((c) => toCard(c, t)) : defaults;
  const shortcuts = cards.shortcut;
  const promo = cards.promo.slice(0, 2).map((c) => toCard(c, t));
  const side = cards.side[0] ? toCard(cards.side[0], t) : null;
  const wide = cards.wide[0] ? toCard(cards.wide[0], t) : null;
  const own = (key) => home[key]?.[lang] || home[key]?.fr || "";

  return (
    <>
      <section className="relative overflow-hidden md:pb-0" data-guide="home-categories">
        <div className="pointer-events-none absolute -left-16 bottom-0 h-56 w-56 " aria-hidden="true" />
        <div className="pointer-events-none absolute -right-16 top-0 h-56 w-56 rounded-full" aria-hidden="true" />
        <div className="relative mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
          <HeroSlider slides={slides} />
        </div>
      </section>

      <QuickLinkCarousel items={shortcuts} />

      <Container>
        <BrandStrip logos={logos} />

        <div id="offers" className="mt-6 scroll-mt-32 grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="order-last grid content-start gap-6 md:grid-cols-2 lg:order-none lg:grid-cols-1">
            <FeatureList />
            {side && <PromoBanner card={side} variant="side" />}
            <DealOfWeek offer={store.week} rating={store.week ? store.rating(store.week.productId) : null} />
          </aside>
          <div className="min-w-0 space-y-8">
            {promo.length > 0 && (
              <div className={`grid gap-5 ${promo.length > 1 ? "md:grid-cols-2" : ""}`}>
                {promo.map((c) => <PromoBanner key={c.key} card={c} variant="promo" />)}
              </div>
            )}
            <LatestGrid store={store} />
            {wide && <PromoBanner card={wide} variant="wide" />}
            <LatestDeals deals={store.deals} rating={store.rating} />
            <CouponBanner code={home.couponCode || ""} title={own("couponTitle")} text={own("couponText")} />
            <SpotlightSection slug={home.spotlightCategory || ""} tree={tree} store={store} />
          </div>
        </div>
      </Container>
    </>
  );
}
