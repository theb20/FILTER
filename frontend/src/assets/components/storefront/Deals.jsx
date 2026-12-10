import { Link } from "react-router-dom";
import Stars from "../Stars.jsx";
import { useI18n } from "../../i18n/i18nContext.js";
import { useProductsById } from "../../lib/catalog.js";
import { productPath } from "../../lib/seo.js";
import { countdownParts, discountPercent, elapsedPercent } from "../../lib/storefront.js";
import { CartButton, DiscountBadge, PriceBlock, SaveButton, StockLine, Thumb } from "./StoreProductCard.jsx";
import { SectionTitle } from "./Sections.jsx";
import { useNow } from "./useStorefront.js";

const UNITS = ["days", "hours", "minutes", "seconds"];
const pad = (n) => String(n).padStart(2, "0");

/** Compte à rebours jusqu'à la fin de l'offre, rafraîchi chaque seconde. */
function Countdown({ endsAt }) {
  const { t } = useI18n();
  const now = useNow(1000);
  const parts = countdownParts(endsAt, now);
  return (
    <div>
      <div className="flex justify-center gap-2" role="timer" aria-label={t("store.timerAria", { d: parts[0], h: parts[1], m: parts[2], s: parts[3] })}>
        {parts.map((v, i) => (
          <span key={UNITS[i]} aria-hidden="true" className="flex w-12 flex-col items-center rounded-[8px] bg-page py-1.5">
            <span className="text-[15px] font-bold tabular-nums text-night">{pad(v)}</span>
            <span className="text-[10px] text-slate">{t(`store.unit.${UNITS[i]}`)}</span>
          </span>
        ))}
      </div>
      <p className="mt-2 text-center text-[11px] text-slate">{t("store.dealEnds")}</p>
    </div>
  );
}

/** Offre de la semaine (colonne de gauche) : un produit, son prix barré et le compte à rebours. */
export function DealOfWeek({ offer, rating }) {
  const { t } = useI18n();
  const { products, ready } = useProductsById(offer ? [offer.productId] : []);
  const p = offer ? products[offer.productId] : null;
  if (!offer || !ready || !p) return null;
  const pct = discountPercent(p.price, offer.compareAtPrice, p.onQuote);
  return (
    <section aria-labelledby="deal-week-title">
      <h2 id="deal-week-title" className="mb-3 text-[15px] font-semibold text-night">{t("store.dealWeek")}</h2>
      <div className="relative rounded-card border border-mist bg-white p-4 text-center">
        <div className="absolute left-4 top-4"><DiscountBadge pct={pct} /></div>
        <div className="absolute right-3 top-3"><SaveButton product={p} /></div>
        <Link to={productPath(p)} tabIndex={-1} aria-hidden="true" className="mx-auto flex aspect-square w-4/5 items-center justify-center">
          <Thumb product={p} className="max-h-full w-full" />
        </Link>
        <h3 className="mt-2 text-small font-medium text-link"><Link to={productPath(p)} className="hover:underline">{p.name}</Link></h3>
        {rating && <p className="mt-1.5 flex justify-center"><Stars value={rating.average} size={13} /></p>}
        <div className="mt-2"><PriceBlock product={p} compareAt={offer.compareAtPrice} align="center" /></div>
        <div className="mt-1"><StockLine product={p} /></div>
        <div className="mt-3 flex justify-center"><CartButton product={p} /></div>
        <div className="mt-4 border-t border-mist pt-4"><Countdown endsAt={offer.endsAt} /></div>
      </div>
    </section>
  );
}

function DealCard({ offer, product: p, rating }) {
  const { t, locale } = useI18n();
  const now = useNow();
  const pct = discountPercent(p.price, offer.compareAtPrice, p.onQuote);
  const elapsed = elapsedPercent(offer, now);
  const end = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(new Date(offer.endsAt));
  return (
    <article className="flex gap-5 rounded-card border border-mist bg-white p-5">
      <div className="relative w-[110px] shrink-0">
        <div className="absolute left-0 top-0 z-10"><DiscountBadge pct={pct} /></div>
        <Link to={productPath(p)} tabIndex={-1} aria-hidden="true" className="flex aspect-square items-center justify-center">
          <Thumb product={p} className="max-h-full w-full" />
        </Link>
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 text-small font-medium leading-snug text-night"><Link to={productPath(p)} className="hover:text-link hover:underline">{p.name}</Link></h3>
        {rating && <p className="mt-1.5"><Stars value={rating.average} size={13} /></p>}
        <div className="mt-2 flex items-end justify-between gap-2">
          <PriceBlock product={p} compareAt={offer.compareAtPrice} />
          <CartButton product={p} />
        </div>
        {elapsed !== null && (
          <div className="mt-2 h-1.5 rounded-full bg-muted" role="progressbar" aria-valuenow={elapsed} aria-valuemin={0} aria-valuemax={100} aria-label={t("store.elapsed")}>
            <div className="h-full rounded-full bg-action" style={{ width: `${elapsed}%` }} />
          </div>
        )}
        <p className="mt-1.5 text-[11px] text-slate">{t("store.endsOn", { date: end })}</p>
      </div>
    </article>
  );
}

/** Bonnes affaires : offres « deal » en cours, deux par ligne. */
export function LatestDeals({ deals, rating }) {
  const { t } = useI18n();
  const { products, ready } = useProductsById(deals.map((o) => o.productId));
  const shown = deals.filter((o) => products[o.productId]);
  if (!ready || shown.length === 0) return null;
  return (
    <section aria-labelledby="deals-title">
      <SectionTitle id="deals-title" title={t("store.deals")} />
      <div className="grid gap-5 md:grid-cols-2">
        {shown.map((o) => <DealCard key={o.id} offer={o} product={products[o.productId]} rating={rating(o.productId)} />)}
      </div>
    </section>
  );
}
