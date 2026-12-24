
import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ArrowUpRight,
  Truck,
  ShieldCheck,
  RotateCcw,
  Headphones,
} from "lucide-react";

import { useI18n } from "../../i18n/i18nContext.js";
import { checkPromo } from "../../lib/promo.js";
import { CardLink } from "./HeroSlider.jsx";

/* ----------------------------------
   PROMOTIONAL BANNERS
---------------------------------- */

const SIZES = {
  promo: {
    container: "min-h-[178px] p-5 md:p-6",
    image: "absolute inset-y-0 right-0 h-full w-[52%] object-cover",
    content: "max-w-[62%]",
    title: "text-[19px] md:text-[22px]",
  },
  side: {
    container: "flex-col",
    image: "mt-5 aspect-[5/4] w-full object-cover",
    content: "p-5 pb-0",
    title: "text-[21px]",
  },
  wide: {
    container: "min-h-[180px] px-6 py-6 md:px-10",
    image: "absolute inset-y-0 right-0 hidden h-full w-[48%] object-cover sm:block",
    content: "max-w-[60%]",
    title: "text-[23px] md:text-[28px]",
  },
};

export function PromoBanner({ card, variant }) {
  const { t } = useI18n();
  const size = SIZES[variant] || SIZES.promo;
  const vertical = variant === "side";

  return (
    <article
      style={{
        backgroundColor: card.bg,
        color: card.fg,
      }}
      className={`relative isolate overflow-hidden rounded-card ${size.container}`}
    >
      {card.img && (
        <img
          src={card.img}
          alt=""
          loading="lazy"
          decoding="async"
          className={`${size.image} ${
            vertical ? "" : "z-[-1]"
          }`}
        />
      )}

      <div className={`relative z-10 ${size.content}`}>
        {card.eyebrow && (
          <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.18em] opacity-70">
            {card.eyebrow}
          </p>
        )}

        <h3 className={`${size.title} font-semibold leading-[1.12] tracking-[-0.04em]`}>
          {card.title}
        </h3>

        {card.text && (
          <p className="mt-2 max-w-[280px] text-[12px] leading-[1.6] opacity-75">
            {card.text}
          </p>
        )}

        <CardLink
          to={card.to}
          className="mt-5 inline-flex items-center gap-3 border-b border-current pb-1 text-[11px] font-semibold transition-opacity hover:opacity-60"
        >
          {card.cta || t("hero.sc.go")}
          <ArrowUpRight size={14} strokeWidth={1.7} />
        </CardLink>
      </div>

      {vertical && card.img && (
        <div className="overflow-hidden">
          <img
            src={card.img}
            alt=""
            loading="lazy"
            decoding="async"
            className={size.image}
          />
        </div>
      )}
    </article>
  );
}

/* ----------------------------------
   BRAND DIRECTORY
---------------------------------- */

export function BrandStrip({ logos }) {
  const { t } = useI18n();

  if (!logos?.length) return null;

  return (
    <section
      aria-label={t("home.partners.title")}
      className="border-y border-mist py-7"
    >
      <div className="mb-6 flex items-center justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-slate">
          {t("home.partners.title")}
        </p>

        <span className="text-[10px] tabular-nums text-slate">
          {String(logos.length).padStart(2, "0")} PARTENAIRES
        </span>
      </div>

      <ul className="flex flex-wrap items-center justify-between gap-x-8 gap-y-7">
        {logos.slice(0, 8).map((logo) => {
          const image = (
            <img
              src={logo.to}
              alt={logo.label}
              loading="lazy"
              decoding="async"
              className="max-h-8 max-w-[105px] object-contain transition-transform duration-300 hover:scale-105"
            />
          );

          return (
            <li
              key={logo.to}
              className="flex min-h-10 items-center justify-center"
            >
              {logo.href ? (
                <a
                  href={logo.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={logo.label}
                  className="flex items-center justify-center"
                >
                  {image}
                </a>
              ) : (
                image
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ----------------------------------
   SERVICE COMMITMENTS
---------------------------------- */

const FEATURES = [
  { key: "ship", Icon: Truck, number: "01" },
  { key: "pay", Icon: ShieldCheck, number: "02" },
  { key: "returns", Icon: RotateCcw, number: "03" },
  { key: "support", Icon: Headphones, number: "04" },
];

export function FeatureList() {
  const { t } = useI18n();

  return (
    <section className="border-t border-mist">
      {FEATURES.map(({ key, Icon, number }) => (
        <article
          key={key}
          className="group flex items-start gap-4 border-b border-mist py-5"
        >
          <span className="pt-1 text-[10px] tabular-nums text-slate/70">
            {number}
          </span>

          <div className="flex-1">
            <h3 className="text-[13px] font-semibold tracking-[-0.02em] text-night">
              {t(`reassure.${key}.title`)}
            </h3>

            <p className="mt-1 max-w-[290px] text-[11px] leading-relaxed text-slate">
              {t(`reassure.${key}.text`)}
            </p>
          </div>

          <Icon
            size={18}
            strokeWidth={1.4}
            className="mt-1 shrink-0 text-slate transition-colors group-hover:text-night"
            aria-hidden="true"
          />
        </article>
      ))}
    </section>
  );
}

/* ----------------------------------
   PROMOTIONAL CODE
---------------------------------- */

export function CouponBanner({ code, title, text }) {
  const { t } = useI18n();

  const [ok, setOk] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;

    setOk(false);
    setCopied(false);

    if (!code) return undefined;

    checkPromo(code, 0)
      .then((result) => {
        if (active) {
          setOk(
            result.status === "valid" ||
            result.status === "minimum"
          );
        }
      })
      .catch(() => {
        if (active) setOk(false);
      });

    return () => {
      active = false;
    };
  }, [code]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  if (!code || !ok) return null;

  return (
    <section className="relative overflow-hidden border border-mist bg-[#f7f6f2]">
      <div className="flex flex-col sm:flex-row">
        <div className="flex flex-1 items-start gap-4 px-5 py-5 md:px-7">
          <div className="min-w-0">
            <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-slate">
              OFFRE SPÉCIALE
            </span>

            <h3 className="mt-2 text-[16px] font-semibold tracking-tight text-night">
              {title || t("store.coupon.title")}
            </h3>

            <p className="mt-1 text-[11px] leading-relaxed text-slate">
              {text || t("store.coupon.text")}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-dashed border-mist px-5 py-4 sm:w-[210px] sm:border-l sm:border-t-0 md:px-6">
          <div className="min-w-0">
            <p className="text-[9px] uppercase tracking-wider text-slate">
              CODE PROMO
            </p>

            <p className="mt-1 truncate font-mono text-[17px] font-bold tracking-[0.08em] text-night">
              {code}
            </p>
          </div>

          <button
            type="button"
            onClick={copy}
            aria-label={t("store.coupon.copy", { code })}
            className="flex h-10 w-10 shrink-0 items-center justify-center border border-night text-night transition-colors hover:bg-night hover:text-white"
          >
            {copied ? (
              <Check size={16} />
            ) : (
              <Copy size={16} />
            )}
          </button>
        </div>
      </div>

      <span role="status" aria-live="polite" className="sr-only">
        {copied ? t("store.coupon.copied") : ""}
      </span>
    </section>
  );
}
