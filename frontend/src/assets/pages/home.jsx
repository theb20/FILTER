import { useRef } from "react";
import { prefersReducedMotion } from "../animation/gsapSetup.js";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import LineArt from "../components/LineArt.jsx";
import Todo from "../components/Todo.jsx";
import HomeSection, { Container, RHYTHM } from "../components/home/HomeSection.jsx";
import Storefront from "../components/storefront/Storefront.jsx";
import Reviews from "../components/Reviews.jsx";
import MissionSection from "../components/sections/MissionSection.jsx";
import { useI18n } from "../i18n/i18nContext.js";
import { fetchBrands, fetchCategories, fetchSectors, useAsync } from "../lib/catalog.js";
import { fetchHomeSettings, fetchPage, fetchPartners, leadParagraphs } from "../lib/content.js";
import { MarkdownInline } from "../components/Markdown.jsx";
import { useSite } from "../store/siteStore.js";
import { SITE_URL, absoluteUrl, useSeo } from "../lib/seo.js";
import JsonLd from "../components/JsonLd.jsx";

const btnPrimary =
  "inline-flex min-h-[44px] items-center gap-2 rounded-full btn-brand px-5 py-2.5 font-bold text-night";

export default function Home() {
  const { t, lang } = useI18n();
  const SITE = useSite();
  const CLAIMS = SITE.claims;
  const CATEGORIES = useAsync(fetchCategories, [lang]).data ?? [];
  const SECTORS = useAsync(fetchSectors, [lang]).data ?? [];
  // Partenaires saisis au backoffice ; à défaut, les logos des marques.
  const partners = useAsync(() => fetchPartners().catch(() => []), [lang]).data ?? [];
  const brandLogos = (useAsync(fetchBrands, [lang]).data ?? []).filter((b) => b.logoUrl).map((b) => ({ to: b.logoUrl, label: b.name }));
  const logoLinks = partners.length > 0 ? partners.map((p) => ({ to: p.logoUrl, label: p.name, href: p.link || "" })) : brandLogos;
  const home = useAsync(() => fetchHomeSettings().catch(() => ({})), [lang]).data ?? {};
  // Texte saisi au backoffice dans la langue courante (à défaut le français), sinon le texte par défaut du site.
  const own = (key, fallback) => home[key]?.[lang] || home[key]?.fr || fallback;
  // « Notre histoire » : page `about` publiée au backoffice (Contenu du site › Pages) ; l'accueil en montre le début.
  const story = useAsync(() => fetchPage("about").catch(() => null), [lang]).data;
  const storyLead = story ? leadParagraphs(story.body, 3) : [];
  const carousel = useRef(null);


  useSeo({ title: t("meta.home"), description: t("meta.homeDesc"), path: "/" });

  const scrollCarousel = (dir) => {
    carousel.current?.scrollBy({ left: dir * 340, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  // Données structurées : le site (nom affiché dans les résultats) et l'organisation, à partir des informations
  // saisies au backoffice (Contenu du site › Informations du site) ; une valeur absente n'est pas déclarée.
  const sameAs = [SITE.linkedinUrl, SITE.facebookUrl, SITE.youtubeUrl].filter(Boolean);
  const structured = [
    { "@context": "https://schema.org", "@type": "WebSite", name: "FilterFinder", url: `${SITE_URL}/`, inLanguage: "fr" },
    ...(SITE.name ? [{
      "@context": "https://schema.org", "@type": "Organization", name: SITE.name, url: `${SITE_URL}/`,
      logo: absoluteUrl(SITE.logoUrl || "/img/logo/web-app-manifest-512x512.png"),
      ...(SITE.email ? { email: SITE.email } : {}),
      ...(SITE.phone ? { telephone: SITE.phone } : {}),
      ...(SITE.address ? { address: { "@type": "PostalAddress", streetAddress: SITE.address } } : {}),
      ...(SITE.phone || SITE.email ? { contactPoint: [{ "@type": "ContactPoint", contactType: "customer service", ...(SITE.phone ? { telephone: SITE.phone } : {}), ...(SITE.email ? { email: SITE.email } : {}) }] } : {}),
      ...(sameAs.length ? { sameAs } : {}),
    }] : []),
  ];

  // Ordre des sections : vitrine (catégories, carrousel, marques, offres, nouveautés, coupon, rayon mis en avant),
  // secteurs, mission, histoire, avis. Les marges et l'espacement viennent du conteneur et du rythme
  // (HomeSection.jsx) : aucune section ne pose les siennes.
  return (
    <div className={`${RHYTHM} py-6 md:py-8`}>
      <JsonLd data={structured} />

      {/* 1. Vitrine : tout est saisi au backoffice (cartes, offres, réglages de l'accueil) */}
      <Storefront tree={CATEGORIES} logos={logoLinks} home={home} />

      {/* 2. Secteurs */}
      <HomeSection id="sectors" data-guide="home-sectors" contained={false}>
        <Container className="grid bg-white gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div>
            <p className="text-micro font-semibold uppercase text-link">{own("sectorsEyebrow", t("home.sectors.eyebrow"))}</p>
            <h2 id="sectors-title" className="mt-1 text-h2 font-bold text-night">{own("sectorsTitle", t("home.sectors.title"))}</h2>
            <p className="mt-4 text-body text-slate">{own("sectorsText", t("home.sectors.text"))}</p>
            <div className="mt-6 flex gap-3">
              <button type="button" aria-label={t("home.sectors.prev")} onClick={() => scrollCarousel(-1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-mist transition duration-200 ease-out hover:border-night hover:bg-night/5">
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <button type="button" aria-label={t("home.sectors.next")} onClick={() => scrollCarousel(1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-mist transition duration-200 ease-out hover:border-night hover:bg-night/5">
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          <ul
            ref={carousel}
            tabIndex={0}
            aria-label={own("sectorsTitle", t("home.sectors.title"))}
            onKeyDown={(e) => { const go = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (go) { e.preventDefault(); scrollCarousel(go); } }}
            className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [scrollbar-width:none]"
          >
            {SECTORS.map(({ id, slug, name, imageUrl }) => (
              <li key={id} className="w-[280px] shrink-0 snap-start overflow-hidden rounded-card border border-mist bg-white transition duration-200 ease-out hover:-translate-y-1 hover:shadow-pop">
                <Link to={`/category?sector=${slug}`} className="block">
                  <div className="h-40 bg-muted" title={t("home.sectors.photo")}>
                    {imageUrl && <img
                      src={imageUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      onError={(e) => { e.currentTarget.style.display = "none"; }}
                      className="h-full w-full object-cover"
                    />}
                  </div>
                  <div className="p-4">
                    <h3 className="text-h3 font-semibold text-night">{name}</h3>
                    <span className="mt-2 inline-flex items-center gap-1 text-small font-semibold text-link">{t("home.sectors.go")} <span aria-hidden="true">→</span></span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </HomeSection>

      {/* 3. Mission */}
      <MissionSection />

      {/* 4. Histoire */}
      <HomeSection id="story" contained={false}>
        <Container>
          <div className="relative grid overflow-hidden rounded-panel bg-navy text-white md:grid-cols-2">
            <LineArt className="pointer-events-none absolute -left-10 top-0 h-full opacity-10" />
            <div className="relative px-6 py-12 md:px-12">
              <h2 id="story-title" className="text-h2 font-bold sm:text-display">
                {t("home.story.title")}{" "}
                <span className="text-action">
                  {CLAIMS.foundedYear ? t("home.story.since", { year: CLAIMS.foundedYear }) : <Todo>{t("todo.sinceYear")}</Todo>}
                </span>
              </h2>

              <div className="mt-4 space-y-3 text-white/85">
                {storyLead.length > 0
                  ? storyLead.map((p, i) => <p key={i}><MarkdownInline text={p} /></p>)
                  : <p><Todo>{t("todo.story")}</Todo></p>}
              </div>

              <Link to="/about" className={`${btnPrimary} mt-6`}>
                {t("home.story.button")} <span aria-hidden="true">→</span>
              </Link>
            </div>
            <div className="relative h-[200px] md:h-auto md:min-h-[320px]">
              <img src={story?.imageUrl || "/img/background/bg_history.png"} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" alt="" />
            </div>
          </div>
        </Container>
      </HomeSection>

      {/* 5. Preuve sociale */}
      <Reviews />
    </div>
  );
}
