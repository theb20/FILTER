import { Link } from "react-router-dom";
import { ArrowUpRight, Star } from "lucide-react";
import Todo from "../Todo.jsx";
import { useI18n } from "../../i18n/i18nContext.js";
import { fetchBrands, fetchStats, useAsync } from "../../lib/catalog.js";
import { fetchPartners, fetchSiteReviews } from "../../lib/content.js";
import { useCommerce, useSite } from "../../store/siteStore.js";

// Carte claire de la grille. `tall` : la carte occupe la hauteur restante de sa colonne.
const Card = ({ children, className = "", tall = false }) => (
  <div
    data-reveal
    className={`rounded-card border border-mist bg-white p-6 transition-shadow duration-200 ease-out hover:shadow-pop ${tall ? "flex-1" : ""} ${className}`}
  >
    {children}
  </div>
);

// Chiffre clé : valeur en très gros, unité en gris, légende dessous.
const Figure = ({ value, unit, caption }) => (
  <div className="mt-auto pt-10">
    <p className="flex items-baseline gap-1 text-display font-bold text-night">
      {value}
      {unit && <span className="text-h2 font-medium text-slate/60">{unit}</span>}
    </p>
    <p className="mt-3 text-small text-slate">{caption}</p>
  </div>
);

/**
 * Section « Mission » de l'accueil : un bandeau clair, un titre sur deux niveaux et une grille asymétrique
 * de cartes. TOUS les chiffres viennent de l'API (catalogue, avis publiés, informations du site saisies au
 * backoffice) ; là où rien n'est renseigné, la carte le dit ou s'efface — aucune valeur n'est inventée.
 * L'apparition au défilement et le fondu sont pris en charge par MotionProvider (attribut `data-reveal`),
 * qui respecte déjà « animations réduites ».
 */
export default function MissionSection() {
  const { t, lang, formatPrice } = useI18n();
  const SITE = useSite();
  const { freeShippingThreshold } = useCommerce();

  const stats = useAsync(() => fetchStats().catch(() => null), [lang]).data;
  const reviews = useAsync(() => fetchSiteReviews().catch(() => null), [lang]).data;

  // Logos : partenaires saisis au backoffice, à défaut les marques du catalogue qui ont un logo.
  const partners = useAsync(() => fetchPartners().catch(() => []), [lang]).data ?? [];
  const brandLogos = (useAsync(() => fetchBrands().catch(() => []), [lang]).data ?? []).filter((b) => b.logoUrl);
  const logos = (partners.length > 0 ? partners : brandLogos).slice(0, 5);

  const number = (n) => n.toLocaleString(lang);
  const rated = reviews?.count > 0 ? reviews : null; // note affichée seulement s'il existe de vrais avis publiés

  return (
    <section className="mx-auto w-full max-w-reading px-4 md:px-6 lg:px-10 xl:px-16" aria-labelledby="mission-title">
      <div className="rounded-panel border border-mist bg-[#FAFAFA] px-5 py-10 sm:px-10 sm:py-12 lg:px-12 lg:py-14">

        {/* ── En-tête : étiquette, titre sur deux niveaux, paragraphe aligné à droite ── */}
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-end">
          <div>
            <p className="text-micro font-semibold uppercase text-link">
              {t("mission.eyebrow")}
            </p>

            <h2 id="mission-title" className="mt-1 text-h2 font-bold text-night">
              <span className="text-slate/70">{t("mission.title1")}</span>{" "}
              <span>{t("mission.title2")}</span>
            </h2>
          </div>

          <p className="max-w-[420px] text-body text-slate lg:pb-1">
            {t("mission.lead", { name: SITE.name || t("mission.weName") })}
          </p>
        </div>

        {/* ── Grille asymétrique : deux colonnes de cartes claires, une carte sombre pleine hauteur ── */}
        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.12fr)] lg:items-stretch">

          {/* Colonne 1 : marques référencées, puis références croisées */}
          <div className="flex flex-col gap-4">
            <Card className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <ul className="flex shrink-0 -space-x-3">
                {logos.length > 0
                  ? logos.slice(0, 4).map((logo) => (
                      <li key={logo.name} className="h-10 w-10 overflow-hidden rounded-full border-2 border-white bg-white shadow-card">
                        <img src={logo.logoUrl} alt={logo.name} loading="lazy" className="h-full w-full object-contain p-1" />
                      </li>
                    ))
                  : [0, 1, 2, 3].map((i) => (
                      <li key={i} className="h-10 w-10 rounded-full border-2 border-white bg-mist" aria-hidden="true" />
                    ))}
              </ul>
              <p className="min-w-0 flex-1 text-right text-micro font-semibold uppercase text-slate">
                {stats?.brands > 0 ? t("mission.brands", { n: number(stats.brands) }) : t("mission.brandsPlain")}
              </p>
            </Card>

            <Card tall className="flex flex-col">
              <p className="text-body leading-7 text-night">{t("mission.crossRefs.text")}</p>
              {SITE.claims.crossReferences ? (
                // Le « + » n'est ajouté que si la valeur saisie au backoffice ne le porte pas déjà.
                <Figure value={SITE.claims.crossReferences} unit={/\+/.test(String(SITE.claims.crossReferences)) ? "" : "+"} caption={t("mission.crossRefs.caption")} />
              ) : (
                <p className="mt-auto pt-10 text-small text-slate">
                  <Todo>{t("todo.number")}</Todo> {t("mission.crossRefs.caption")}
                </p>
              )}
            </Card>
          </div>

          {/* Colonne 2 : catalogue publié, puis l'information de service du moment */}
          <div className="flex flex-col gap-4">
            <Card tall className="flex flex-col">
              <p className="text-body leading-7 text-night">{t("mission.catalog.text")}</p>
              {stats?.products > 0 ? (
                <Figure value={number(stats.products)} caption={t("mission.catalog.caption")} />
              ) : (
                // Catalogue encore vide (ou API muette) : on n'affiche pas un « 0 » qui se lirait comme une promesse.
                <p className="mt-auto pt-10 text-small text-slate">{t("mission.catalog.pending")}</p>
              )}
            </Card>

            <Card className="flex items-center gap-3">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-trust" aria-hidden="true" />
              <p className="text-micro font-semibold uppercase text-slate">
                {freeShippingThreshold !== null
                  ? t("mission.freeShipping", { amount: formatPrice(freeShippingThreshold) })
                  : t("mission.quote")}
              </p>
            </Card>
          </div>

          {/* Colonne 3 : carte sombre, graphique d'arrière-plan très discret */}
          <div
            data-reveal
            className="relative flex min-h-[320px] flex-col overflow-hidden rounded-card bg-night p-7 text-white md:col-span-2 lg:col-span-1"
          >
            <svg viewBox="0 0 320 220" className="pointer-events-none absolute -bottom-6 right-0 h-[72%] w-[86%] text-white/[0.06]" aria-hidden="true">
              <path d="M8 196c44 0 58-58 96-58s44 44 80 10 50-104 128-130" fill="none" stroke="currentColor" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M258 6h58v58" fill="none" stroke="currentColor" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round" />
            </svg>

            <p className="relative max-w-[330px] text-body leading-7 text-white/90">{t("mission.dark.text")}</p>

            <div className="relative mt-auto flex flex-wrap items-end justify-between gap-4 pt-10">
              {rated ? (
                <p className="flex items-baseline gap-1 text-display font-bold">
                  {rated.average.toLocaleString(lang, { minimumFractionDigits: 1 })}
                  <span className="text-h2 font-medium text-white/50">/5</span>
                </p>
              ) : (
                <Link
                  to="/quote"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full btn-brand px-5 py-2.5 text-small font-bold"
                >
                  {t("mission.dark.cta")} <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              )}

              {rated && (
                <div className="text-right">
                  <span className="flex justify-end gap-0.5 text-action" aria-hidden="true">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star key={n} size={14} className={n <= Math.round(rated.average) ? "fill-current" : "text-white/25"} />
                    ))}
                  </span>
                  <p className="mt-1.5 text-micro font-semibold uppercase text-white/60">
                    {t("mission.dark.trust", { n: number(rated.count) })}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
