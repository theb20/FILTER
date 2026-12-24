import { Link } from "react-router-dom";
import { productPath } from "../../lib/seo.js";
import { discountPercent } from "../../lib/storefront.js";
import { useI18n } from "../../i18n/i18nContext.js";
import { CartButton, DiscountBadge, PriceBlock, SaveButton, StockLine, Thumb } from "../storefront/StoreProductCard.jsx";
import Stars from "../Stars.jsx";

export default function CatalogListingCard({ product, offer, rating }) {
  const { t } = useI18n();
  const compareAt = offer?.compareAtPrice ?? null;
  const pct = discountPercent(product.price, compareAt, product.onQuote);

  return (
    <article className="group flex h-full flex-col">
      <div className="relative">
        <Link
          to={productPath(product)}
          tabIndex={-1}
          aria-hidden="true"
          className="flex aspect-square items-center justify-center overflow-hidden rounded-[8px] bg-[#f5f6f7]"
        >
          <Thumb product={product} className="h-[82%] w-[82%] mix-blend-multiply transition-transform duration-300 group-hover:scale-105" />
        </Link>
        <div className="absolute left-2 top-2"><DiscountBadge pct={pct} /></div>
        <div className="absolute right-2 top-2"><SaveButton product={product} /></div>
      </div>
      <div className="flex flex-1 flex-col px-1 pt-2.5">
        {product.categoryName && <p className="text-[11px] font-semibold text-slate">{product.categoryName}</p>}
        {product.brand && <p className="mt-0.5 text-[13px] font-bold text-night">{product.brand}</p>}
        <h3 className="mt-0.5 line-clamp-2 text-[14px] leading-snug text-night">
          <Link to={productPath(product)} className="hover:text-link hover:underline">{product.name}</Link>
        </h3>
        {rating && (
          <p className="mt-1 flex items-center gap-1 text-[12px] text-night">
            <Stars value={rating.average} size={12} />
            <span>{rating.average.toFixed(1)}</span>
            <span className="text-slate">· {t("store.reviews", { n: rating.count })}</span>
          </p>
        )}
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <PriceBlock product={product} compareAt={compareAt} />
          {product.availability === "out_of_stock"
            ? <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[10px] font-semibold text-slate">{t("cart.stock.out")}</span>
            : <CartButton product={product} />}
        </div>
        {product.availability !== "out_of_stock" && <div className="mt-1"><StockLine product={product} /></div>}
      </div>
    </article>
  );
}
