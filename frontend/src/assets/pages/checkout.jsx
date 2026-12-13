import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowLeft, ArrowRight, Loader2, LogIn, ShieldCheck } from "lucide-react";

import { buildLines } from "../lib/cartLines.js";
import { useProductsById } from "../lib/catalog.js";
import { itemCount, subtotal } from "../lib/cartMath.js";
import { computeTotals, deliveryWindow } from "../lib/cartTotals.js";
import { checkPromo } from "../lib/promo.js";
import {
  DEFAULT_COUNTRY,
  EMPTY_ADDRESS,
  STEPS,
  buildOrderRequest,
  buildPaymentRequest,
  canReachStep,
  checkoutErrors,
  effectiveBilling,
  firstIncompleteStep,
  prefillAddress,
} from "../lib/checkout.js";
import { fetchPaymentMethods, newIdempotencyKey, placeOrder, rememberPayment, startPayment, syncServerCart } from "../lib/orders.js";
import { usePrivatePage } from "../lib/seo.js";

import { useAddressStore } from "../store/addressStore.js";
import { useAuth } from "../store/authStore.js";
import { useCartHydrated, useCartStore } from "../store/cartStore.js";
import { useDeliveryLocationStore } from "../store/deliveryLocationStore.js";
import { useCommerce } from "../store/siteStore.js";

import { useI18n } from "../i18n/i18nContext.js";
import { useNotify } from "../configurations/notificationContext.js";

import AddressFields from "../components/checkout/AddressFields.jsx";
import SavedAddresses from "../components/checkout/SavedAddresses.jsx";
import CheckoutSteps from "../components/checkout/CheckoutSteps.jsx";
import CheckoutTotals from "../components/checkout/CheckoutTotals.jsx";
import PaymentMethodList from "../components/checkout/PaymentMethodList.jsx";
import ReviewPanel from "../components/checkout/ReviewPanel.jsx";
import DeliveryEstimate from "../components/cart/DeliveryEstimate.jsx";
import CartSkeleton from "../components/cart/CartSkeleton.jsx";
import { card, field, label, primary, secondary } from "../components/checkout/ui.js";

// Tunnel de commande, suite directe du panier : adresses → livraison → paiement → relecture.
// Le panier reste la source des articles ; la commande, les montants définitifs et le paiement sont créés
// PAR LE SERVEUR (`POST /orders` puis `POST /payments`). Aucune commande n'est simulée côté navigateur :
// tant que le gateway ne sert pas ces routes, l'étape finale affiche clairement l'indisponibilité.
export default function Checkout() {
  const { t, formatPrice } = useI18n();
  const notify = useNotify();
  const navigate = useNavigate();
  const hydrated = useCartHydrated();

  const authStatus = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);

  const { items, saved, promoCode, zone: zoneId, note, setZone, setNote } = useCartStore();
  const deliveryLocation = useDeliveryLocationStore((s) => s.location);
  const savedAddresses = useAddressStore((s) => s.list);
  const rememberAddress = useAddressStore((s) => s.save);
  const forgetAddress = useAddressStore((s) => s.remove);
  const { vatRate: VAT_RATE, freeShippingThreshold: FREE_SHIPPING_THRESHOLD, zones: SHIPPING_ZONES, defaultZone } = useCommerce();

  usePrivatePage(t("meta.checkout"));

  const [now] = useState(() => new Date());
  const [step, setStep] = useState(/** @type {typeof STEPS[number]} */ ("address"));
  const [touched, setTouched] = useState({});
  const [shipping, setShipping] = useState(EMPTY_ADDRESS);
  const [billing, setBilling] = useState(EMPTY_ADDRESS);
  const [sameBilling, setSameBilling] = useState(true);
  const [methodCode, setMethodCode] = useState("");
  const [payerPhone, setPayerPhone] = useState("");
  const [customerReference, setCustomerReference] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [saveAddress, setSaveAddress] = useState(false);
  const [methods, setMethods] = useState([]);
  const [methodsState, setMethodsState] = useState("loading"); // loading | ready | error
  const [promoResult, setPromoResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState(null); // { error, lines? }
  const [idempotencyKey] = useState(() => newIdempotencyKey());

  // ── Articles du panier ────────────────────────────────────────────────────────────────────────
  const { products, ready } = useProductsById([...items, ...saved].map((i) => i.id));
  const lines = buildLines(items, products);
  const priced = lines.filter((line) => !line.onQuote);
  const sub = subtotal(priced);
  const count = itemCount(lines);

  const loading = !hydrated || !ready;
  const outOfStock = lines.some((line) => line.status === "out");
  const blocked = outOfStock || lines.some((line) => line.onQuote);
  const empty = !loading && lines.length === 0;

  // Préremplit l'adresse depuis le compte et complète les champs vides avec le lieu choisi dans l'en-tête.
  useEffect(() => {
    if (authStatus === "unknown") return;
    setShipping((current) => {
      const address =
        authStatus === "authenticated" && user && current.line1 === "" && current.contactName === ""
          ? prefillAddress(user)
          : current;
      return {
        ...address,
        city: deliveryLocation.city || address.city,
        postalCode: deliveryLocation.postalCode || address.postalCode,
      };
    });
  }, [authStatus, user, deliveryLocation.city, deliveryLocation.postalCode]);

  // Zone de livraison : celle du panier, sinon celle par défaut de la boutique, sinon la première
  // proposée (même résolution que le panier). Rien n'est choisi tant que la boutique n'a aucune zone.
  const zone =
    SHIPPING_ZONES.find((z) => z.id === zoneId) ??
    SHIPPING_ZONES.find((z) => z.id === defaultZone) ??
    SHIPPING_ZONES[0] ??
    null;

  // La zone retenue est mémorisée dans le panier : le récapitulatif et le tunnel affichent la même.
  useEffect(() => {
    if (zone && zone.id !== zoneId) setZone(zone.id);
  }, [zone, zoneId, setZone]);

  // ── Code promo déjà appliqué au panier : revalidé pour l'affichage des montants ────────────────
  useEffect(() => {
    let live = true;
    if (!promoCode) {
      setPromoResult(null);
      return () => { live = false; };
    }
    checkPromo(promoCode, sub)
      .then((result) => { if (live) setPromoResult(result); })
      .catch(() => { if (live) setPromoResult(null); });
    return () => { live = false; };
  }, [promoCode, sub]);

  const totals = computeTotals({
    subtotal: sub,
    promo: promoResult?.status === "valid" ? promoResult.promo : null,
    zone,
    freeThreshold: FREE_SHIPPING_THRESHOLD,
    vatRate: VAT_RATE,
  });
  const payable = VAT_RATE !== null ? totals.ttc : totals.ht;

  // ── Moyens de paiement activés pour le pays de livraison ──────────────────────────────────────
  const country = shipping.country || DEFAULT_COUNTRY;
  useEffect(() => {
    let live = true;
    setMethodsState("loading");
    fetchPaymentMethods(country).then((r) => {
      if (!live) return;
      if (!r.ok) {
        setMethods([]);
        // 404/501 : la route n'est pas encore servie par le gateway — c'est dit tel quel, sans rien simuler.
        setMethodsState(r.error === "unavailable" ? "unavailable" : "error");
        return;
      }
      setMethods(r.methods);
      setMethodsState("ready");
      setMethodCode((current) => (r.methods.some((m) => m.code === current) ? current : ""));
    });
    return () => { live = false; };
  }, [country, authStatus]);

  const method = methods.find((m) => m.code === methodCode) ?? null;

  const errors = useMemo(
    () => checkoutErrors({ shipping, billing, sameBilling, zoneId: zone?.id ?? "", method, payerPhone, total: payable, acceptTerms }),
    [shipping, billing, sameBilling, zone, method, payerPhone, payable, acceptTerms],
  );

  // Les erreurs ne s'affichent qu'une fois l'étape quittée (ou l'envoi tenté).
  const visible = (name) => (touched[step] ? errors[step] : {})[name];
  const stepErrors = touched[step] ? errors[step] : {};

  const done = (s) => Object.keys(errors[s]).length === 0;
  const reachable = (s) => canReachStep(s, errors);

  const goTo = (next) => {
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goNext = () => {
    setTouched((x) => ({ ...x, [step]: true }));
    if (Object.keys(errors[step]).length > 0) return;
    // L'adresse n'est gardée (dans ce navigateur) que si la personne l'a demandé.
    if (step === "address" && saveAddress) {
      rememberAddress(shipping);
      notify(t("checkout.addr.savedMsg"), "success");
      setSaveAddress(false);
    }
    const index = STEPS.indexOf(step);
    if (index < STEPS.length - 1) goTo(STEPS[index + 1]);
  };

  const goBack = () => {
    const index = STEPS.indexOf(step);
    if (index > 0) goTo(STEPS[index - 1]);
  };

  const changeShipping = (name, value) => {
    setShipping((a) => ({ ...a, [name]: value }));
    setFailure(null);
  };
  const changeBilling = (name, value) => {
    setBilling((a) => ({ ...a, [name]: value }));
    setFailure(null);
  };

  // ── Envoi : commande puis paiement ────────────────────────────────────────────────────────────
  const submit = async () => {
    setTouched({ address: true, delivery: true, payment: true, review: true });
    const blockingStep = firstIncompleteStep(errors);
    if (blockingStep) return goTo(blockingStep);
    if (authStatus !== "authenticated") return goTo("review");

    setSubmitting(true);
    setFailure(null);

    // Le panier serveur reprend d'abord celui de ce navigateur (lignes, zone, code promo) : c'est lui que la
    // commande consomme, avec les prix et le stock relus côté serveur.
    const synced = await syncServerCart({ items, zone: zone?.id ?? "", promoCode });
    if (!synced.ok) {
      setSubmitting(false);
      setFailure(synced);
      return;
    }

    const order = await placeOrder(
      buildOrderRequest({ shipping, billing, sameBilling, methodCode, customerReference, note }),
      idempotencyKey,
    );

    if (!order.ok) {
      setSubmitting(false);
      setFailure(order);
      return;
    }

    // La commande existe : le panier local a été consommé, on le vide (et le code promo avec lui).
    const cart = useCartStore.getState();
    for (const line of order.order.lines ?? []) cart.removeItem(line.productId);
    for (const entry of items) cart.removeItem(entry.id);
    cart.clearPromo();

    const payment = await startPayment(
      buildPaymentRequest({ orderId: order.order.id, methodCode, payerPhone, origin: window.location.origin }),
      newIdempotencyKey(),
    );
    setSubmitting(false);
    if (payment.ok) rememberPayment(order.order.id, payment.intent.id);

    // Commande enregistrée : on y va dans tous les cas, le paiement s'y reprend si son initiation a échoué.
    if (payment.ok && payment.intent.action?.type === "redirect" && payment.intent.action.url) {
      window.location.assign(payment.intent.action.url);
      return;
    }
    if (!payment.ok) notify(t("checkout.err.paymentStart"), "error", 9000);
    navigate(`/commande/${order.order.id}`, { replace: true });
  };

  // ── Garde-fous : panier vide ou non commandable ────────────────────────────────────────────────
  if (loading) {
    return (
      <main className="mx-auto mt-2.5 w-full max-w-[1400px] px-2.5 pb-8">
        <div className={card}><CartSkeleton /></div>
      </main>
    );
  }

  if (empty || blocked) {
    return (
      <main className="mx-auto mt-2.5 w-full max-w-[720px] px-2.5 pb-8">
        <div className={`${card} text-center`}>
          <AlertTriangle size={28} className="mx-auto text-gray-400" aria-hidden="true" />
          <h1 className="mt-3 text-[20px] font-semibold text-night">{t(empty ? "cart.empty" : outOfStock ? "checkout.outOfStockBlocked" : "checkout.blocked")}</h1>
          <Link to="/basket" className={`${primary} mt-5 inline-flex`}>{t("checkout.backToCart")}</Link>
        </div>
      </main>
    );
  }

  const window_ = zone ? deliveryWindow(now, zone) : null;
  const isLast = step === "review";

  return (
    <main className="mx-auto mt-2.5 w-full max-w-[1400px] space-y-3 px-2.5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[12px] text-gray-500">
          <Link to="/basket" className="transition-colors hover:text-night">{t("cart.title")}</Link>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-night">{t("checkout.title")}</span>
        </div>
        <Link to="/basket" className="inline-flex items-center gap-2 text-[13px] font-medium text-night transition-colors hover:text-gray-500">
          <ArrowLeft size={15} aria-hidden="true" />
          {t("checkout.backToCart")}
        </Link>
      </div>

      <CheckoutSteps current={step} reachable={reachable} done={done} onGo={goTo} />

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className={card} aria-labelledby="checkout-title">
          <h1 id="checkout-title" className="text-[22px] font-medium leading-tight text-night sm:text-[24px]">
            {t(`checkout.step.${step}`)}
          </h1>
          <p className="mt-1 text-[12.5px] text-gray-500">{t(`checkout.help.${step}`)}</p>

          <div className="mt-5 space-y-5">
            {step === "address" && (
              <>
                <SavedAddresses
                  list={savedAddresses}
                  current={shipping}
                  onUse={(address) => { setShipping({ ...address }); setFailure(null); }}
                  onRemove={forgetAddress}
                  onNew={() => { setShipping(EMPTY_ADDRESS); setSaveAddress(false); }}
                />

                <AddressFields prefix="shipping" value={shipping} errors={stepErrors} onChange={changeShipping} />

                <label className="flex items-start gap-2.5 text-[13.5px] text-gray-700">
                  <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} className="mt-0.5 h-4 w-4 accent-night" />
                  <span>
                    {t("checkout.addr.saveLabel")}
                    <span className="block text-[12px] text-gray-500">{t("checkout.addr.saveHint")}</span>
                  </span>
                </label>

                <div className="border-t border-gray-100 pt-4">
                  <label className="flex items-start gap-2.5 text-[13.5px] text-gray-700">
                    <input type="checkbox" checked={sameBilling} onChange={(e) => setSameBilling(e.target.checked)} className="mt-0.5 h-4 w-4 accent-night" />
                    {t("checkout.billing.sameLabel")}
                  </label>

                  {!sameBilling && (
                    <div className="mt-4">
                      <h2 className="mb-3 text-[14px] font-semibold text-night">{t("checkout.review.billing")}</h2>
                      <AddressFields prefix="billing" value={billing} errors={stepErrors} onChange={changeBilling} />
                    </div>
                  )}
                </div>
              </>
            )}

            {step === "delivery" && (
              <>
                {SHIPPING_ZONES.length === 0 ? (
                  <p role="status" className="text-[13.5px] text-gray-700">{t("checkout.err.noZones")}</p>
                ) : (
                  zone && window_ && (
                    <DeliveryEstimate zones={SHIPPING_ZONES} zoneId={zone.id} window={window_} onChange={setZone} />
                  )
                )}
                {zone && (
                  <p className="text-[13px] text-gray-600">
                    {t("cart.shipping")} : {totals.freeShipping ? <span className="font-medium text-green-700">{t("cart.free")}</span> : formatPrice(totals.shipping)}
                  </p>
                )}
                {visible("zone") && <p role="alert" className="text-[12.5px] text-red-700">{t(visible("zone"))}</p>}
              </>
            )}

            {step === "payment" && (
              <PaymentMethodList
                methods={methods}
                state={methodsState}
                selected={methodCode}
                onSelect={(code) => { setMethodCode(code); setFailure(null); }}
                total={payable}
                payerPhone={payerPhone}
                onPayerPhone={setPayerPhone}
                errors={stepErrors}
              />
            )}

            {step === "review" && (
              <>
                <ReviewPanel
                  shipping={shipping}
                  billing={effectiveBilling(shipping, billing, sameBilling)}
                  sameBilling={sameBilling}
                  zone={zone}
                  deliveryWindow={window_}
                  method={method}
                  customerReference={customerReference}
                  note={note}
                  onGo={goTo}
                />

                <div className="grid gap-4 border-t border-gray-100 pt-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="customer-reference" className={label}>
                      {t("checkout.reference")} <span className="text-gray-400">{t("auth.optional")}</span>
                    </label>
                    <input id="customer-reference" value={customerReference} onChange={(e) => setCustomerReference(e.target.value)} maxLength={100}
                      placeholder={t("cart.note.placeholder")} className={field} />
                  </div>
                  <div>
                    <label htmlFor="checkout-note" className={label}>
                      {t("checkout.note")} <span className="text-gray-400">{t("auth.optional")}</span>
                    </label>
                    <input id="checkout-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200}
                      placeholder={t("checkout.note.ph")} className={field} />
                  </div>
                </div>

                {authStatus !== "authenticated" && (
                  <div className="flex flex-wrap items-center gap-3 rounded-[8px] border border-gray-200 bg-gray-50 p-3.5">
                    <ShieldCheck size={18} className="shrink-0 text-gray-600" aria-hidden="true" />
                    <p className="min-w-0 flex-1 text-[13px] text-gray-700">{t("checkout.signinRequired")}</p>
                    <Link to="/sign" className="inline-flex items-center gap-2 rounded-[8px] bg-night px-4 py-2 text-[13px] font-medium text-white">
                      <LogIn size={15} aria-hidden="true" /> {t("auth.signin")}
                    </Link>
                  </div>
                )}

                <label className="flex items-start gap-2.5 text-[13.5px] text-gray-700">
                  <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} className="mt-0.5 h-4 w-4 accent-night" />
                  <span>
                    {t("checkout.terms.before")}{" "}
                    <Link to="/terms" className="text-link hover:underline">{t("info.terms")}</Link>{" "}
                    {t("checkout.terms.and")}{" "}
                    <Link to="/privacy" className="text-link hover:underline">{t("footer.privacy")}</Link>.
                  </span>
                </label>
                {visible("acceptTerms") && <p role="alert" className="text-[12.5px] text-red-700">{t(visible("acceptTerms"))}</p>}

                {failure && (
                  <div role="alert" className="rounded-[8px] border border-red-200 bg-red-50 p-3.5 text-[13px] text-red-800">
                    <p className="font-medium">{t(failure.fields?.some((f) => f.message) ? "checkout.err.fixCart" : `checkout.err.${failure.error}`)}</p>
                    {failure.fields?.length > 0 && (
                      <ul className="mt-1.5 list-inside list-disc">
                        {failure.fields.map((f, i) => (
                          <li key={`${f.code}-${f.field ?? i}`}>{f.message || (f.field ? `${f.field} — ${f.code}` : f.code)}</li>
                        ))}
                      </ul>
                    )}
                    {failure.fields?.length > 0 && (
                      <Link to="/basket" className="mt-2.5 inline-block font-medium text-red-900 underline">{t("checkout.backToCart")}</Link>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
            {step === "address" ? (
              <Link to="/basket" className={secondary}>{t("checkout.backToCart")}</Link>
            ) : (
              <button type="button" onClick={goBack} className={secondary}>{t("checkout.back")}</button>
            )}

            {isLast ? (
              <button type="button" onClick={submit} disabled={submitting || authStatus !== "authenticated"} className={`${primary} inline-flex items-center gap-2`}>
                {submitting && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
                {t("checkout.placeOrder", { amount: formatPrice(payable) })}
              </button>
            ) : (
              <button type="button" onClick={goNext} className={`${primary} inline-flex items-center gap-2`}>
                {t("checkout.next")} <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </section>

        <CheckoutTotals lines={lines} totals={totals} vatRate={VAT_RATE} count={count} />
      </div>
    </main>
  );
}
