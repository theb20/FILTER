
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ShoppingCart,
  ArrowLeft,
  ShieldCheck,
  PackageCheck,
  RefreshCw,
} from "lucide-react";

import { buildLines } from "../lib/cartLines.js";
import { useProductsById } from "../lib/catalog.js";
import { itemCount, subtotal } from "../lib/cartMath.js";
import {
  computeTotals,
  deliveryWindow,
  quoteEligibility,
} from "../lib/cartTotals.js";
import { checkPromo } from "../lib/promo.js";

import { useCommerce } from "../store/siteStore.js";
import { useCartHydrated, useCartStore } from "../store/cartStore.js";

import { useNotify } from "../configurations/notificationContext.js";
import { useI18n } from "../i18n/i18nContext.js";

import CartItem from "../components/cart/CartItem.jsx";
import CartSkeleton from "../components/cart/CartSkeleton.jsx";
import DeliveryEstimate from "../components/cart/DeliveryEstimate.jsx";
import OrderSummary from "../components/cart/OrderSummary.jsx";
import PromoCode from "../components/cart/PromoCode.jsx";
import ShippingProgress from "../components/cart/ShippingProgress.jsx";
import SavedItems from "../components/cart/SavedItems.jsx";

import { usePrivatePage } from "../lib/seo.js";

export default function Cart() {
  const { t, formatPrice } = useI18n();
  const notify = useNotify();
  const navigate = useNavigate();
  const hydrated = useCartHydrated();

  const {
    items,
    saved,
    promoCode,
    zone: zoneId,
    note,
    setQuantity,
    removeItem,
    restoreItem,
    saveForLater,
    moveToCart,
    removeSaved,
    applyPromo,
    clearPromo,
    setZone,
    setNote,
  } = useCartStore();

  const [now] = useState(() => new Date());
  const [promoResult, setPromoResult] = useState(null);
  const [promoLoading, setPromoLoading] = useState(false);

  const {
    vatRate: VAT_RATE,
    freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
    quoteThresholds: QUOTE_THRESHOLDS,
    zones: SHIPPING_ZONES,
    defaultZone,
  } = useCommerce();

  usePrivatePage(t("meta.cart"));

  // --------------------------------------------------
  // PRODUCTS
  // --------------------------------------------------

  const productIds = [...items, ...saved].map((item) => item.id);

  const { products, ready } = useProductsById(productIds);

  const lines = buildLines(items, products);
  const savedLines = buildLines(saved, products);

  const priced = lines.filter((line) => !line.onQuote);

  const sub = subtotal(priced);
  const count = itemCount(lines);

  const loading = !hydrated || !ready;
  const emptyCart = !loading && lines.length === 0;
  const hasItems = lines.length > 0;

  // --------------------------------------------------
  // CART STATUS
  // --------------------------------------------------

  const outOfStock = lines.some((line) => line.status === "out");
  const hasQuoteItems = lines.some((line) => line.onQuote);

  const blockReason = outOfStock
    ? "out"
    : hasQuoteItems
      ? "quote"
      : null;

  const blocked = blockReason !== null;

  const quote = quoteEligibility(
    count,
    sub,
    QUOTE_THRESHOLDS
  );

  // --------------------------------------------------
  // SHIPPING ZONE
  // --------------------------------------------------

  const zone =
    SHIPPING_ZONES.find((z) => z.id === zoneId) ??
    SHIPPING_ZONES.find((z) => z.id === defaultZone) ??
    SHIPPING_ZONES[0] ??
    null;

  // --------------------------------------------------
  // PROMO CODE
  // --------------------------------------------------

  useEffect(() => {
    let live = true;

    if (!promoCode) {
      setPromoResult(null);
      setPromoLoading(false);
      return () => {
        live = false;
      };
    }

    setPromoLoading(true);

    checkPromo(promoCode, sub)
      .then((result) => {
        if (live) {
          setPromoResult(result);
        }
      })
      .catch(() => {
        if (live) {
          setPromoResult(null);
        }
      })
      .finally(() => {
        if (live) {
          setPromoLoading(false);
        }
      });

    return () => {
      live = false;
    };
  }, [promoCode, sub]);

  // --------------------------------------------------
  // TOTALS
  // --------------------------------------------------

  const totals = computeTotals({
    subtotal: sub,
    promo:
      promoResult?.status === "valid"
        ? promoResult.promo
        : null,
    zone,
    freeThreshold: FREE_SHIPPING_THRESHOLD,
    vatRate: VAT_RATE,
  });

  // --------------------------------------------------
  // CART ACTIONS
  // --------------------------------------------------

  const remove = (id) => {
    const removed = removeItem(id);

    if (!removed) return;

    const name = products[id]?.name ?? "";

    notify(
      t("cart.removed", { name }),
      "info",
      8000,
      {
        label: t("cart.undo"),
        onClick: () =>
          restoreItem(removed.entry, removed.index),
      }
    );
  };

  const save = (id) => {
    saveForLater(id);

    notify(
      t("cart.savedMsg", {
        name: products[id]?.name ?? "",
      }),
      "info"
    );
  };

  const updateQuantity = (id, quantity) => {
    setQuantity(id, quantity);
  };

  const handleCheckout = () => {
    if (blocked || !hasItems) return;

    // Suite du parcours : tunnel de commande (adresses, livraison, paiement, relecture).
    navigate("/checkout");
  };

  const handleQuote = () => {
    notify(t("cart.quotePdfDemo"), "demo");
  };

  // --------------------------------------------------
  // SHIPPING PROGRESS
  // --------------------------------------------------

  const shippingProgress =
    zone && FREE_SHIPPING_THRESHOLD !== null ? (
      <ShippingProgress
        eligible={zone.freeEligible}
        free={totals.freeShipping}
        remaining={totals.remainingForFree}
        progress={totals.progress}
      />
    ) : null;

  const delivery =
    zone ? (
      <DeliveryEstimate
        zones={SHIPPING_ZONES}
        zoneId={zone.id}
        window={deliveryWindow(now, zone)}
        onChange={setZone}
      />
    ) : null;

  // --------------------------------------------------
  // PAGE
  // --------------------------------------------------

  return (
    <main className="mx-auto mt-2.5 w-full max-w-[1400px] space-y-3 px-2.5 pb-8">

      {/* ==============================================
          PAGE HEADER
      ============================================== */}

      <div className="flex flex-wrap items-center justify-between gap-3">

        <div className="flex items-center gap-2 text-[12px] text-gray-500">
          <Link
            to="/category"
            className="transition-colors hover:text-night"
          >
            {t("cart.browse")}
          </Link>

          <span aria-hidden="true">/</span>

          <span className="font-medium text-night">
            {t("cart.title")}
          </span>
        </div>

        {!loading && hasItems && (
          <Link
            to="/category"
            className="inline-flex items-center gap-2 text-[13px] font-medium text-night transition-colors hover:text-gray-500"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            {t("cart.browse")}
          </Link>
        )}
      </div>

      {/* ==============================================
          MAIN CART LAYOUT
      ============================================== */}

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">

        {/* ============================================
            CART PRODUCTS
        ============================================ */}

        <section
          data-guide="cart-lines"
          className="min-w-0 rounded-[6px] bg-white p-4 shadow-card sm:p-5"
          aria-labelledby="cart-title"
          aria-busy={loading}
        >

          {/* HEADER */}

          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-gray-200 pb-3">

            <div className="flex items-center gap-3">

              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] bg-gray-50">
                <ShoppingCart
                  size={21}
                  className="text-night"
                  aria-hidden="true"
                />
              </div>

              <div>
                <h1
                  id="cart-title"
                  className="text-[26px] font-medium leading-tight text-night sm:text-[28px]"
                >
                  {t("cart.title")}
                </h1>

                {!loading && (
                  <p className="mt-1 text-[12px] text-gray-500">
                    {t("cart.subtotalCount", { n: count })}
                  </p>
                )}
              </div>

            </div>

            {!emptyCart && !loading && (
              <span className="hidden shrink-0 text-[12.5px] text-gray-600 sm:block sm:w-[150px] sm:text-right">
                {t("cart.price")}
              </span>
            )}

          </div>

          {/* LOADING */}

          {loading && (
            <div className="py-2">
              <CartSkeleton />
            </div>
          )}

          {/* EMPTY CART */}

          {emptyCart && (
            <div className="py-14 text-center">

              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-gray-50">
                <ShoppingCart
                  size={36}
                  className="text-gray-300"
                  aria-hidden="true"
                />
              </div>

              <p className="mt-5 text-[19px] font-semibold text-night">
                {t("cart.empty")}
              </p>

              <p className="mx-auto mt-2 max-w-[360px] text-[13px] leading-6 text-gray-500">
                Votre panier est actuellement vide. Découvrez notre catalogue pour trouver les produits qui vous intéressent.
              </p>

              <Link
                to="/category"
                className="mt-6 inline-flex items-center justify-center gap-2 rounded-[8px] btn-brand px-7 py-3 text-[14px] font-bold text-night focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night"
              >
                {t("cart.browse")}
                <span aria-hidden="true">→</span>
              </Link>

            </div>
          )}

          {/* CART ITEMS */}

          {!loading && hasItems && (
            <>

              <ul
                className="divide-y divide-gray-100"
                aria-live="polite"
                aria-relevant="additions removals text"
              >
                {lines.map((line) => (
                  <CartItem
                    key={line.id}
                    line={line}
                    onQuantity={(quantity) =>
                      updateQuantity(line.id, quantity)
                    }
                    onRemove={() => remove(line.id)}
                    onSaveForLater={() => save(line.id)}
                  />
                ))}
              </ul>

              {/* CART SUBTOTAL */}

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-4">

                <Link
                  to="/category"
                  className="inline-flex items-center gap-2 text-[13px] font-medium text-gray-600 transition-colors hover:text-night"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  {t("cart.browse")}
                </Link>

                <p className="text-right text-[16px] text-night sm:text-[18px]">
                  {t("cart.subtotalCount", { n: count })}
                  {" "}
                  <span className="font-bold">
                    {formatPrice(totals.subtotal)}
                  </span>
                </p>

              </div>

            </>
          )}

          {/* TRUST INFORMATION */}

          <div className="mt-6 grid grid-cols-1 gap-3 border-t border-gray-100 pt-4 sm:grid-cols-2">

            <div className="flex items-center gap-3 text-[12px] text-gray-500">
              <ShieldCheck
                size={19}
                className="shrink-0 text-gray-500"
                aria-hidden="true"
              />
              <span>
                Paiement sécurisé
              </span>
            </div>

            <div className="flex items-center gap-3 text-[12px] text-gray-500">
              <PackageCheck
                size={19}
                className="shrink-0 text-gray-500"
                aria-hidden="true"
              />
              <span>
                Suivi et estimation de livraison
              </span>
            </div>

          </div>

        </section>

        {/* ============================================
            ORDER SUMMARY
        ============================================ */}

        <aside
          className="min-w-0 lg:sticky lg:top-4"
          aria-label="Récapitulatif de commande"
        >

          <OrderSummary
            totals={totals}
            vatRate={VAT_RATE}
            empty={!hasItems}
            blocked={blocked}
            blockReason={blockReason}
            count={count}
            note={note}
            onNote={setNote}
            onCheckout={handleCheckout}
            quote={quote}
            quoteThresholds={QUOTE_THRESHOLDS}
            onDownloadQuote={handleQuote}

            shipping={shippingProgress}

            delivery={delivery}

            promo={
              <PromoCode
                appliedCode={promoCode}
                appliedResult={promoResult}
                validate={(code) => checkPromo(code, sub)}
                onApply={applyPromo}
                onClear={clearPromo}
              />
            }
          />

          {/* PROMO VALIDATION STATUS */}

          {promoLoading && (
            <div
              className="mt-2 flex items-center gap-2 rounded-[6px] bg-white p-3 text-[12px] text-gray-500 shadow-card"
              role="status"
            >
              <RefreshCw
                size={14}
                className="animate-spin"
                aria-hidden="true"
              />
              Vérification du code promotionnel...
            </div>
          )}

        </aside>

      </div>

      {/* ==============================================
          SAVED ITEMS
      ============================================== */}

      {hydrated && (
        <section
          className="space-y-3"
          aria-label="Articles sauvegardés"
        >
          <SavedItems
            lines={savedLines}
            onMoveToCart={moveToCart}
            onRemove={removeSaved}
          />
        </section>
      )}

    </main>
  );
}
