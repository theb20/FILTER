import { useEffect, useState } from "react";
import { Check, Copy, Headphones, RotateCcw, ShieldCheck, Ticket, Truck } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { checkPromo } from "../../lib/promo.js";
import { CardLink } from "./HeroSlider.jsx";

const SIZES = {
  // paire de bannières côte à côte
  promo: { box: "h-[160px] p-5", img: "absolute bottom-0 right-0 h-full w-[45%] object-cover md:[mask-image:linear-gradient(to_right,transparent,#000_35%)]", title: "text-[18px]" },
  // bannière verticale de la colonne de gauche
  side: { box: "flex-col p-5 pb-0", img: "mt-4 aspect-[4/3] w-full rounded-t-[8px] object-cover", title: "text-[18px]" },
  // bannière large du contenu
  wide: { box: "h-[150px] px-6 md:px-8", img: "absolute inset-y-0 right-0 hidden h-full w-[45%] object-cover sm:block [mask-image:linear-gradient(to_right,transparent,#000_30%)]", title: "text-[21px]" },
};

/** Bannière promotionnelle saisie au backoffice (Cartes du hero, emplacement promo / side / wide). */
export function PromoBanner({ card, variant }) {
  const { t } = useI18n();
  const size = SIZES[variant];
  const vertical = variant === "side";
  return (
    <div style={{ backgroundColor: card.bg, color: card.fg }} className={`relative flex overflow-hidden rounded-card ${vertical ? "" : "items-center"} ${size.box}`}>
      {!vertical && card.img && <img src={card.img} alt="" loading="lazy" className={size.img} />}
      <div className={vertical ? "relative" : "relative max-w-[58%]"}>
        {card.eyebrow && <p className="text-[10px] font-semibold uppercase tracking-wider opacity-80">{card.eyebrow}</p>}
        <h3 className={`mt-1 font-bold leading-tight ${size.title}`}>{card.title}</h3>
        {card.text && <p className="mb-3 mt-1 line-clamp-2 text-[12px] opacity-85">{card.text}</p>}
        <CardLink to={card.to} className="mt-1 inline-flex items-center gap-1.5 rounded-full btn-brand px-4 py-1.5 text-[12px] font-bold text-night">
          {card.cta || t("hero.sc.go")} <span aria-hidden="true">→</span>
        </CardLink>
      </div>
      {vertical && card.img && <img src={card.img} alt="" loading="lazy" className={size.img} />}
    </div>
  );
}

/** Bandeau des marques et partenaires : logos en niveaux de gris, en couleur au survol. */
export function BrandStrip({ logos }) {
  const { t } = useI18n();
  if (logos.length === 0) return null;
  return (
    <section aria-label={t("home.partners.title")} className="border-b border-mist py-8">
      <ul className="grid grid-cols-3 items-center gap-x-6 gap-y-6 md:grid-cols-6">
        {logos.slice(0, 6).map((logo) => {
          const img = <img src={logo.to} alt={logo.label} loading="lazy" decoding="async" className="mx-auto max-h-10 max-w-full object-contain opacity-50 grayscale transition duration-200 hover:opacity-100 hover:grayscale-0" />;
          return (
            <li key={logo.to} className="flex h-12 items-center justify-center">
              {logo.href ? <a href={logo.href} target="_blank" rel="noopener noreferrer" className="flex h-full w-full items-center justify-center">{img}</a> : img}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const FEATURES = [
  { key: "ship", Icon: Truck },
  { key: "pay", Icon: ShieldCheck },
  { key: "returns", Icon: RotateCcw },
  { key: "support", Icon: Headphones },
];

/** Engagements du site (mêmes textes que le bandeau de réassurance), en liste verticale. */
export function FeatureList() {
  const { t } = useI18n();
  return (
    <ul className="rounded-card border border-mist bg-white px-4">
      {FEATURES.map(({ key, Icon }, i) => (
        <li key={key} className={`flex gap-3 py-4 ${i ? "border-t border-mist" : ""}`}>
          <Icon size={22} aria-hidden="true" className="shrink-0 text-link" />
          <div>
            <p className="text-small font-semibold text-night">{t(`reassure.${key}.title`)}</p>
            <p className="mt-0.5 text-[12px] leading-snug text-slate">{t(`reassure.${key}.text`)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Bandeau coupon : code promo choisi dans les réglages de l'accueil. Affiché seulement si l'API confirme que le
 * code existe et est actif (le minimum d'achat éventuel n'empêche pas l'affichage).
 */
export function CouponBanner({ code, title, text }) {
  const { t } = useI18n();
  const [ok, setOk] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    setOk(false);
    if (!code) return undefined;
    checkPromo(code, 0).then((r) => live && setOk(r.status === "valid" || r.status === "minimum"), () => {});
    return () => { live = false; };
  }, [code]);
  if (!code || !ok) return null;
  const copy = () => {
    navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {});
  };
  return (
    <div className="flex flex-col gap-3 rounded-card bg-night px-6 py-4 text-white sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-[14px] font-semibold">{title || t("store.coupon.title")}</p>
        <p className="text-[12px] text-white/70">{text || t("store.coupon.text")}</p>
      </div>
      <button type="button" onClick={copy} className="flex w-fit items-center gap-2 rounded-full border border-dashed border-action-soft px-4 py-1.5 text-[15px] font-bold tracking-wide text-action-soft transition-colors hover:bg-white/10" aria-label={t("store.coupon.copy", { code })}>
        <Ticket size={17} aria-hidden="true" /> {code}
        {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" className="opacity-70" />}
        <span role="status" className="sr-only">{copied ? t("store.coupon.copied") : ""}</span>
      </button>
    </div>
  );
}
