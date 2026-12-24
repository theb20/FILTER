import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Quote, Star } from "lucide-react";
import { useI18n } from "../i18n/i18nContext.js";
import { fetchSiteReviews } from "../lib/content.js";
import { useAsync } from "../lib/catalog.js";
import { useSite } from "../store/siteStore.js";

const PLACEHOLDER_SLOTS = 8;

function Stars({ value }) {
  return (
    <span className="flex gap-0.5 text-[#f08b7d]" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={13} className={n <= value ? "fill-current" : "text-gray-300"} />
      ))}
    </span>
  );
}

function ReviewCard({ review, index, lang }) {
  const { t } = useI18n();
  const placeholder = review.placeholder;
  const tint = index % 2 === 0 ? "bg-white" : "bg-[#f5f9fb]";
  const date = review.date
    ? new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(new Date(review.date))
    : null;

  return (
    <figure className={`relative flex h-[160px] flex-col overflow-hidden p-4 shadow-[0_4px_16px_rgba(15,26,45,0.04)] transition-shadow duration-200 hover:shadow-pop ${tint}`}>
      <div className="flex items-center justify-between gap-2">
        {placeholder ? (
          <span className="text-[9px] ">{t("home.reviews.placeholderLabel")}</span>
        ) : (
          <>
            <Stars value={review.rating} />
            <span className="sr-only">{t("home.reviews.rated", { n: review.rating })}</span>
          </>
        )}
        <Quote size={15} className="shrink-0 text-action/45" aria-hidden="true" />
      </div>
      {placeholder ? (
        <>
          <p className="mt-2 text-[11px] font-semibold text-night">{t("home.reviews.placeholderTitle")}</p>
          <p className="mt-1 flex-1 text-[11px] leading-[1.45] text-slate">{t("home.reviews.placeholderText")}</p>
          <figcaption className="mt-2 border-t border-black/5 pt-2 text-[10px] font-medium text-slate">
            {t("home.reviews.placeholderCaption")}
          </figcaption>
        </>
      ) : (
        <>
          {review.title && <p className="mt-2 truncate text-[11px] font-semibold text-night">{review.title}</p>}
          <blockquote className="mt-1 flex-1 overflow-hidden text-[11px] leading-[1.45] text-slate [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:3]">
            “{review.text}”
          </blockquote>
          <figcaption className="mt-2 flex min-w-0 items-center gap-2 border-t border-black/5 pt-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/80 text-[11px] font-bold text-night" aria-hidden="true">
              {review.author.charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 text-[10px] leading-tight">
              <strong className="block truncate text-night">{review.author}</strong>
              <span className="flex min-w-0 items-center gap-1 text-slate">
                {review.company && <span className="truncate">{review.company}</span>}
                {review.company && date && <span aria-hidden="true">·</span>}
                {date && <time className="shrink-0" dateTime={review.date}>{date}</time>}
              </span>
            </span>
          </figcaption>
        </>
      )}
    </figure>
  );
}

function ReviewColumn({ cards, direction, label, lang }) {
  return (
    <div className="review-column-viewport" tabIndex={0} role="region" aria-label={label}>
      <div className="review-column-track" data-direction={direction}>
        {[0, 1].map((copy) => (
          <ul key={copy} className="flex flex-col gap-3 pb-2" aria-hidden={copy === 1 ? "true" : undefined}>
            {cards.map((review, index) => (
              <li key={`${copy}-${review.id}`}>
                <ReviewCard review={review} index={index} lang={lang} />
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

export default function Reviews() {
  const { t, lang } = useI18n();
  const { hash } = useLocation();
  const SITE = useSite();
  const data = useAsync(fetchSiteReviews, [lang]).data;
  const REVIEWS = data?.items ?? [];
  const count = data?.count ?? 0;
  const average = count > 0 ? data.average : 0;
  const cards = [
    ...REVIEWS,
    ...Array.from({ length: Math.max(0, PLACEHOLDER_SLOTS - REVIEWS.length) }, (_, i) => ({
      id: `placeholder-${i}`,
      placeholder: true,
    })),
  ];
  const columns = (numberOfColumns) =>
    Array.from({ length: numberOfColumns }, (_, column) => cards.filter((_, index) => index % numberOfColumns === column));

  useEffect(() => {
    if (hash === "#reviews") {
      document.getElementById("reviews")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [hash]);

  return (
    <section id="reviews" className="relative left-1/2 w-screen -translate-x-1/2 scroll-mt-40 " aria-labelledby="reviews-title">
      <div className="mx-auto max-w-reading">
        <div className=" bg-white px-5 py-8 shadow-[0_18px_55px_rgba(76,132,161,0.12)] sm:px-8 sm:py-10 lg:px-11 lg:py-12">
          <header className="grid gap-5 md:grid-cols-[1fr_1.15fr] md:items-center">
            <div>
              <p className="text-micro font-semibold tracking-wide text-link">{t("home.reviews.eyebrow")}</p>
              <h2 id="reviews-title" className="mt-1 max-w-[390px] text-h2 font-bold leading-tight  sm:text-display">{t("home.reviews.title")}</h2>
              {count > 0 && (
                <div className="mt-4 flex items-center gap-3">
                  <span className="text-2xl font-bold text-night">{average.toLocaleString(lang, { minimumFractionDigits: 1 })}</span>
                  <div>
                    <Stars value={Math.round(average)} />
                    <p className="mt-1 text-[11px] text-slate">{t("home.reviews.count", { n: count })}</p>
                  </div>
                </div>
              )}
            </div>
            <p className="max-w-xl text-small leading-relaxed text-slate sm:text-body md:justify-self-end">
              {t("home.reviews.text", { name: SITE.name })}
            </p>
          </header>

          <div className="mt-7 sm:mt-9">
            <div className="grid grid-cols-1 gap-3 md:hidden">
              <ReviewColumn cards={cards} direction="up" label={t("home.reviews.title")} lang={lang} />
            </div>
            <div className="hidden grid-cols-2 gap-3 md:grid lg:hidden">
              {columns(2).map((column, index) => (
                <ReviewColumn key={index} cards={column} direction={index % 2 ? "down" : "up"} label={t("home.reviews.title")} lang={lang} />
              ))}
            </div>
            <div className="hidden grid-cols-3 gap-3 lg:grid">
              {columns(3).map((column, index) => (
                <ReviewColumn key={index} cards={column} direction={index % 2 ? "down" : "up"} label={t("home.reviews.title")} lang={lang} />
              ))}
            </div>
          </div>

          <div className="mt-6">
            {SITE.reviewsUrl ? (
              <a
                href={SITE.reviewsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full btn-brand px-5 py-2.5 text-small font-bold text-white"
              >
                {t("home.reviews.button")} <span aria-hidden="true">→</span>
              </a>
            ) : (
              <Link to="/contact" className="inline-flex min-h-[44px] items-center gap-2 rounded-full btn-brand px-5 py-2.5 text-small font-bold text-white">
                {t("home.reviews.give")} <span aria-hidden="true">→</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
