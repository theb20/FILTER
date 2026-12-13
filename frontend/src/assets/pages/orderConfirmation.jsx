import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Copy, FileText, Loader2, RefreshCw } from "lucide-react";

import { ORDER_FLOW, DIAL_CODE, buildPaymentRequest, moneyToNumber, orderStepIndex } from "../lib/checkout.js";
import { fetchOrder, fetchPayment, newIdempotencyKey, rememberPayment, rememberedPayment, startPayment } from "../lib/orders.js";
import { usePrivatePage } from "../lib/seo.js";

import { useAuth } from "../store/authStore.js";
import { useI18n } from "../i18n/i18nContext.js";
import { useNotify } from "../configurations/notificationContext.js";

import OrderTracker from "../components/tracker/OrderTracker.jsx";
import { Box, Clipboard, House, Truck } from "../components/tracker/Illustrations.jsx";
import { card, primary, secondary } from "../components/checkout/ui.js";

const STEP_ICONS = { placed: Clipboard, preparing: Box, shipped: Truck, delivered: House };

/** Montant d'un objet `Money` du contrat, formaté dans la devise du site. */
const Amount = ({ money }) => {
  const { formatPrice } = useI18n();
  const value = moneyToNumber(money);
  return <>{value === null ? "—" : formatPrice(value)}</>;
};

const AddressLines = ({ address }) => {
  const { lang } = useI18n();
  const regions = new Intl.DisplayNames([lang], { type: "region" });
  return (
  <>
    {address.contactName && <p className="font-medium text-night">{address.contactName}</p>}
    <p>{address.line1}</p>
    {address.line2 && <p>{address.line2}</p>}
    <p>{[address.postalCode, address.city, address.region].filter(Boolean).join(" ")}</p>
    <p>{address.country ? regions.of(address.country) ?? address.country : ""}</p>
    {address.phone && <p>{address.phone.startsWith("+") ? address.phone : `${DIAL_CODE} ${address.phone}`}</p>}
  </>
  );
};

// Commande passée : confirmation, suivi logistique, état du paiement et reprise du paiement si besoin.
// Tout vient de `GET /orders/{id}` : aucun montant ni statut n'est reconstitué côté navigateur.
export default function OrderConfirmation() {
  const { id } = useParams();
  const { t, locale } = useI18n();
  const notify = useNotify();
  const authStatus = useAuth((s) => s.status);
  const [params] = useSearchParams();

  const [state, setState] = useState("loading"); // loading | ready | error
  const [error, setError] = useState(null);
  const [order, setOrder] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const [bankInstructions, setBankInstructions] = useState(null);
  const [checking, setChecking] = useState(false);

  usePrivatePage(t("meta.order"));

  const load = useCallback(async () => {
    setState("loading");
    const r = await fetchOrder(id);
    if (!r.ok) {
      setError(r.error);
      setState("error");
      return;
    }
    setOrder(r.order);
    setState("ready");
  }, [id]);

  useEffect(() => {
    if (authStatus === "authenticated") load();
  }, [authStatus, load]);

  const orderId = order?.id;
  const kind = order?.paymentMethod?.kind;
  const awaitingPayment = Boolean(order) && order.paymentStatus !== "paid" && order.status !== "cancelled";

  // Virement : les instructions (titulaire, banque, référence à rappeler) restent affichées tant que rien n'est reçu.
  // La clé est propre à la commande : le serveur renvoie le même virement annoncé, jamais un doublon.
  useEffect(() => {
    if (!awaitingPayment || kind !== "bank_transfer") return undefined;
    let live = true;
    startPayment(buildPaymentRequest({ orderId, methodCode: order.paymentMethod.code, payerPhone: "", origin: window.location.origin }), `bank-${orderId}`)
      .then((r) => {
        if (!live || !r.ok) return;
        rememberPayment(orderId, r.intent.id);
        if (r.intent.action?.type === "instructions") setBankInstructions(r.intent.action.instructions ?? null);
      });
    return () => { live = false; };
  }, [awaitingPayment, kind, orderId]); // eslint-disable-line react-hooks/exhaustive-deps -- le code du moyen suit la commande

  // Retour du prestataire Mobile Money : le paiement est relu chez lui (via le serveur) quelques secondes, puis la
  // commande, que le service de commande marque payée dès qu'il reçoit la confirmation.
  useEffect(() => {
    const paymentId = orderId ? rememberedPayment(orderId) : null;
    if (!awaitingPayment || kind !== "mobile_money" || !paymentId || params.get("paiement") === "annule") return undefined;
    let live = true;
    const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
    (async () => {
      setChecking(true);
      for (let attempt = 0; attempt < 8 && live; attempt += 1) {
        const p = await fetchPayment(paymentId);
        if (!live) return;
        const status = p.ok ? p.intent.status : null;
        if (status === "succeeded") {
          const o = await fetchOrder(orderId);
          if (live && o.ok && o.order.paymentStatus === "paid") { setOrder(o.order); break; }
        } else if (status && status !== "requires_action" && status !== "processing") {
          break; // échec, abandon ou expiration : le bouton de reprise reste proposé
        }
        await pause(3000);
      }
      if (live) setChecking(false);
    })();
    return () => { live = false; };
  }, [awaitingPayment, kind, orderId, params]);

  if (authStatus === "anonymous") return <Navigate to="/sign" replace />;

  if (authStatus === "unknown" || state === "loading") {
    return (
      <main className="mx-auto mt-2.5 w-full max-w-[900px] px-2.5 pb-8">
        <div className={`${card} flex items-center gap-2 text-gray-500`} role="status">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" /> {t("loading")}
        </div>
      </main>
    );
  }

  if (state === "error") {
    return (
      <main className="mx-auto mt-2.5 w-full max-w-[720px] px-2.5 pb-8">
        <div className={`${card} text-center`}>
          <AlertTriangle size={28} className="mx-auto text-gray-400" aria-hidden="true" />
          <h1 className="mt-3 text-[20px] font-semibold text-night">{t(`checkout.err.${error}`)}</h1>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button type="button" onClick={load} className={secondary}>{t("data.retry")}</button>
            <Link to="/basket" className={primary}>{t("cart.title")}</Link>
          </div>
        </div>
      </main>
    );
  }

  const cancelled = order.status === "cancelled";
  const steps = ORDER_FLOW.map((key) => ({ key, label: t(`order.status.${key}`), Icon: STEP_ICONS[key] }));
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" });
  const paidOrFree = order.paymentStatus === "paid";

  const retryPayment = async () => {
    setRetrying(true);
    const r = await startPayment(
      buildPaymentRequest({ orderId: order.id, methodCode: order.paymentMethod.code, payerPhone: "", origin: window.location.origin }),
      newIdempotencyKey(),
    );
    setRetrying(false);
    if (!r.ok) return notify(t(`checkout.err.${r.error}`), "error", 9000);
    rememberPayment(order.id, r.intent.id);
    if (r.intent.action?.type === "redirect" && r.intent.action.url) return window.location.assign(r.intent.action.url);
    if (r.intent.action?.type === "instructions" && r.intent.action.instructions) return setBankInstructions(r.intent.action.instructions);
    notify(t("order.payment.started"), "info", 9000);
    load();
  };

  return (
    <main className="mx-auto mt-2.5 w-full max-w-[900px] space-y-3 px-2.5 pb-8">
      <div className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {cancelled ? (
              <AlertTriangle size={26} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={26} className="mt-0.5 shrink-0 text-green-600" aria-hidden="true" />
            )}
            <div>
              <h1 className="text-[22px] font-medium leading-tight text-night sm:text-[24px]">
                {t(cancelled ? "order.cancelled.title" : "order.placed.title")}
              </h1>
              <p className="mt-1 text-[13px] text-gray-600">
                {t("order.number", { number: order.number })} · {dates.format(new Date(order.placedAt))}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { navigator.clipboard?.writeText(order.number); notify(t("order.copied"), "success"); }}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-link hover:underline"
          >
            <Copy size={13} aria-hidden="true" /> {t("order.copy")}
          </button>
        </div>

        {params.get("paiement") === "annule" && !paidOrFree && (
          <p role="status" className="mt-4 rounded-[8px] border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-900">
            {t("order.payment.abandoned")}
          </p>
        )}

        <div className="mt-5">
          <OrderTracker
            steps={steps}
            current={orderStepIndex(order.status)}
            tone={order.status === "delivered" ? "green" : "blue"}
            title={t("order.track.title")}
            titleAccent={`#${order.number}`}
            meta={[
              [t("order.payment.label"), t(`order.paystatus.${order.paymentStatus}`)],
              ...(order.paymentExpiresAt ? [[t("order.payment.expires"), dates.format(new Date(order.paymentExpiresAt))]] : []),
              ...(order.dueAt ? [[t("order.payment.due"), dates.format(new Date(order.dueAt))]] : []),
            ]}
          />
        </div>

        {!paidOrFree && !cancelled && order.paymentMethod.kind === "cash_on_delivery" && (
          <p className="mt-4 rounded-[8px] border border-gray-200 bg-gray-50 p-3.5 text-[13px] text-gray-700">{t("order.payment.cod")}</p>
        )}

        {!paidOrFree && !cancelled && bankInstructions && (
          <section className="mt-4 rounded-[8px] border border-blue-200 bg-blue-50 p-3.5" aria-labelledby="order-bank">
            <h2 id="order-bank" className="text-[14px] font-semibold text-night">{t("order.bank.title")}</h2>
            <p className="mt-2 whitespace-pre-line text-[13px] leading-6 text-gray-800">{bankInstructions}</p>
            <p className="mt-2 text-[12.5px] text-gray-600">{t("order.bank.note")}</p>
          </section>
        )}

        {checking && !paidOrFree && (
          <p role="status" className="mt-4 inline-flex items-center gap-2 text-[13px] text-gray-600">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" /> {t("order.payment.checking")}
          </p>
        )}

        {!paidOrFree && !cancelled && order.paymentMethod.kind !== "cash_on_delivery" && !(order.paymentMethod.kind === "bank_transfer" && bankInstructions) && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[8px] border border-gray-200 bg-gray-50 p-3.5">
            <p className="min-w-0 flex-1 text-[13px] text-gray-700">{t("order.payment.pending")}</p>
            <button type="button" onClick={retryPayment} disabled={retrying} className={`${primary} inline-flex items-center gap-2`}>
              {retrying ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
              {t("order.payment.resume")}
            </button>
          </div>
        )}
      </div>

      <section className={card} aria-labelledby="order-lines">
        <h2 id="order-lines" className="text-[15px] font-bold text-night">{t("order.lines")}</h2>
        <ul className="mt-3 divide-y divide-gray-100">
          {order.lines.map((line) => (
            <li key={`${line.productId}-${line.sku}`} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-night">{line.name}</p>
                <p className="text-[12.5px] text-gray-500">{line.sku} · {t("checkout.qty", { n: line.quantity })}</p>
              </div>
              <p className="text-[14px] font-medium text-night"><Amount money={line.lineTotal} /></p>
            </li>
          ))}
        </ul>

        <dl className="mt-3 space-y-1.5 border-t border-gray-200 pt-3 text-[13px]">
          <div className="flex justify-between gap-3"><dt>{t("cart.subtotal")}</dt><dd><Amount money={order.totals.subtotal} /></dd></div>
          {moneyToNumber(order.totals.promoDiscount) > 0 && (
            <div className="flex justify-between gap-3 text-green-700"><dt>{t("cart.discount")}</dt><dd>−<Amount money={order.totals.promoDiscount} /></dd></div>
          )}
          <div className="flex justify-between gap-3">
            <dt>{t("cart.shipping")}</dt>
            <dd>{order.totals.freeShipping ? <span className="font-medium text-green-700">{t("cart.free")}</span> : <Amount money={order.totals.shipping} />}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-gray-200 pt-1.5 font-medium"><dt>{t("cart.ht")}</dt><dd><Amount money={order.totals.totalExclTax} /></dd></div>
          <div className="flex justify-between gap-3 text-gray-600"><dt>{t("cart.vat", { rate: order.totals.taxRateBp / 100 })}</dt><dd><Amount money={order.totals.tax} /></dd></div>
          <div className="flex justify-between gap-3 border-t border-gray-200 pt-2 text-[17px] font-bold text-night"><dt>{t("cart.ttc")}</dt><dd><Amount money={order.totals.totalInclTax} /></dd></div>
        </dl>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className={card} aria-labelledby="order-shipping">
          <h2 id="order-shipping" className="text-[15px] font-bold text-night">{t("checkout.review.shipping")}</h2>
          <div className="mt-2 text-[13px] leading-6 text-gray-700"><AddressLines address={order.shippingAddress} /></div>
        </section>
        <section className={card} aria-labelledby="order-billing">
          <h2 id="order-billing" className="text-[15px] font-bold text-night">{t("checkout.review.billing")}</h2>
          <div className="mt-2 text-[13px] leading-6 text-gray-700"><AddressLines address={order.billingAddress} /></div>
          <p className="mt-3 text-[13px] text-gray-700">
            {t("checkout.review.payment")} : {t(`checkout.pay.kind.${order.paymentMethod.kind}`)}
            <span className="block text-[12px] text-gray-500">{order.paymentMethod.code}</span>
          </p>
          {order.invoice && (
            // Le PDF de la facture s'obtient par un appel authentifié (`GET /orders/{id}/invoice`) : pas de lien
            // direct, qui partirait sans le jeton. Le numéro suffit ici, le téléchargement viendra avec la route.
            <p className="mt-3 inline-flex items-center gap-2 text-[12.5px] text-gray-600">
              <FileText size={14} aria-hidden="true" /> {t("order.invoice", { number: order.invoice.number })}
            </p>
          )}
        </section>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <Link to="/category" className={secondary}>{t("cart.browse")}</Link>
        <Link to="/profil#commandes" className={secondary}>{t("orders.mine")}</Link>
      </div>
    </main>
  );
}
