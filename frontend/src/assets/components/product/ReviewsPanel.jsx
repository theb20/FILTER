import { useState } from "react";
import { BadgeCheck, CircleUserRound, Star } from "lucide-react";
const REVIEWS_PREVIEW = 3; // avis affichés avant « Voir tous les avis »
import { ratingStats } from "../../lib/productUtils.js";
import { useI18n } from "../../i18n/i18nContext.js";

function ReviewStars({ value, size = 16 }) {
  const { t } = useI18n();
  return (
    <span role="img" aria-label={t("pd.stars", { n: value })} className="inline-flex gap-0.5 text-amber-600">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} aria-hidden="true" className={i <= Math.round(value) ? "fill-current" : "text-gray-300"} />
      ))}
    </span>
  );
}

// Avis clients réels uniquement. `bare` : contenu seul, sans panneau ni titre.
export default function ReviewsPanel({ reviews = [], bare = false }) {
  const REVIEWS = reviews;
  const { t, locale } = useI18n();
  const [all, setAll] = useState(false);
  const stats = ratingStats(REVIEWS);
  const shown = all ? REVIEWS : REVIEWS.slice(0, REVIEWS_PREVIEW);
  const date = (iso) => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso));

  const body = (
    <>
      {REVIEWS.length === 0 ? (
        <p className="mt-3 text-gray-700">{t("pd.reviews.none")}</p>
      ) : (<>
      <div className="mt-3 grid max-w-[650px] grid-cols-[92px_minmax(0,1fr)] items-center gap-4 rounded-xl border border-gray-200 p-4 sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-5">
        <div>
          <p className="text-[34px] font-bold leading-none sm:text-[40px]">{stats.average.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</p>
          <ReviewStars value={stats.average} size={15} />
          <p className="mt-1 text-xs text-gray-600">{t("pd.reviews.based", { n: stats.count })}</p>
        </div>
        <ul className="space-y-1" aria-label={t("pd.reviews.distribution")}>
          {stats.distribution.map((d) => (
            <li key={d.stars} className="grid grid-cols-[18px_minmax(0,1fr)_26px] items-center gap-2 text-sm">
              <span className="text-gray-700">{d.stars}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden="true"><span className="block h-full rounded-full bg-amber-600" style={{ width: `${d.percent}%` }} /></span>
              <span className="text-right text-gray-500">{d.count}</span>
            </li>
          ))}
        </ul>
      </div>

      <details className="mt-3 w-fit text-sm">
        <summary className="cursor-pointer font-medium text-gray-600 underline underline-offset-2 hover:text-night">{t("pd.reviews.origin")}</summary>
        <p className="mt-2 max-w-[70ch] text-gray-600">{t("pd.reviews.originText")}</p>
      </details>

      <ul className="mt-4 divide-y divide-gray-200">
        {shown.map((r) => (
          <li key={r.id} className="py-4">
            <div className="flex items-start gap-3">
              <CircleUserRound size={36} className="shrink-0 fill-gray-100 text-gray-300" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-night">{[r.author, r.company].filter(Boolean).join(", ")}</p>
                <time dateTime={r.date} className="block text-xs text-gray-600">{date(r.date)}</time>
                <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <ReviewStars value={r.rating} size={14} />
                  {r.verified && <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700"><BadgeCheck size={13} aria-hidden="true" />{t("pd.reviews.verified")}</span>}
                </p>
                {r.title && <p className="mt-1 text-sm font-semibold text-night">{r.title}</p>}
                <p className="mt-1 text-sm leading-relaxed text-gray-700">{r.text}</p>
                {Array.isArray(r.media) && r.media.length > 0 && (
                  <ul className="mt-3 grid max-w-[520px] grid-cols-2 gap-2 sm:grid-cols-3" aria-label={t("pd.reviews.mediaLabel", { author: r.author })}>
                    {r.media.map((src, index) => {
                      const isVideo = /\.(mp4|webm)(?:[?#].*)?$/i.test(src);
                      return (
                        <li key={`${src}-${index}`} className="overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
                          {isVideo
                            ? <video src={src} controls preload="metadata" playsInline className="h-32 w-full object-contain" aria-label={t("pd.reviews.mediaAlt", { author: r.author, n: index + 1 })} />
                            : <img src={src} alt={t("pd.reviews.mediaAlt", { author: r.author, n: index + 1 })} loading="lazy" className="h-32 w-full object-contain" />}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>

      {REVIEWS.length > REVIEWS_PREVIEW && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="mt-2 w-full rounded-[6px] border border-gray-300 py-2 font-medium text-link hover:bg-gray-50">
          {all ? t("pd.reviews.less") : t("pd.reviews.all")}
        </button>
      )}
      </>)}
    </>
  );

  if (bare) return <div data-guide="product-reviews">{body}</div>;
  return (
    <section id="reviews" data-guide="product-reviews" aria-labelledby="pd-reviews-title" className="rounded-[8px] bg-white p-5 shadow-card">
      <h2 id="pd-reviews-title" className="text-[20px] font-bold">{t("pd.reviews")}</h2>
      {body}
    </section>
  );
}
