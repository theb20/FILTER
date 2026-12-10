import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Package, RefreshCw } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { useNotify } from "../../configurations/notificationContext.js";
import { ORDER_FLOW, canCancelOrder, isPaymentOverdue, moneyToNumber, orderTone, pageWindow, paymentTone } from "../../lib/checkout.js";
import { cancelOrder, fetchMyOrders } from "../../lib/orders.js";
import { btnGhost, card, cardTitle, fmtDate } from "./ui.js";

const TONES = {
  success: "bg-green-50 text-green-800",
  warning: "bg-amber-50 text-amber-900",
  danger: "bg-red-50 text-red-800",
  info: "bg-info text-link",
  neutral: "bg-gray-100 text-gray-700",
};

const Badge = ({ tone, children }) => (
  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-medium ${TONES[tone]}`}>{children}</span>
);

const PAGE_SIZE = 10;

// Onglet « Commandes » du compte : liste paginée de `GET /orders`, filtrable par statut logistique.
// Montants et statuts viennent du serveur ; rien n'est recalculé ici (le retard de paiement, lui, se déduit
// du couple paiement en attente + échéance dépassée, comme le précise le contrat).
export default function OrdersPanel() {
  const { t, lang, formatPrice } = useI18n();
  const notify = useNotify();
  const [state, setState] = useState("loading"); // loading | ready | error
  const [error, setError] = useState(null);
  const [orders, setOrders] = useState([]);
  const [info, setInfo] = useState(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [cancelling, setCancelling] = useState(null);
  const [now] = useState(() => new Date());

  const load = useCallback(async () => {
    setState("loading");
    const r = await fetchMyOrders({ page, pageSize: PAGE_SIZE, status: status || undefined });
    if (!r.ok) {
      setError(r.error);
      setState("error");
      return;
    }
    setOrders(r.items);
    setInfo(r.page ?? null);
    setState("ready");
  }, [page, status]);

  useEffect(() => { load(); }, [load]);

  const askCancel = async (order) => {
    if (!window.confirm(t("orders.cancel.confirm", { number: order.number }))) return;
    setCancelling(order.id);
    const r = await cancelOrder(order.id);
    setCancelling(null);
    if (!r.ok) return notify(t(`checkout.err.${r.error}`), "error", 9000);
    notify(t("orders.cancel.done", { number: order.number }), "success");
    load();
  };

  const pages = info ? pageWindow(info.page, info.totalPages) : [];

  return (
    <section className={card} data-guide="profile-orders" aria-labelledby="orders-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="orders-title" className={cardTitle}><Package size={20} aria-hidden="true" /> {t("profile.orders")}</h2>

        <div className="flex items-center gap-2">
          <label htmlFor="orders-status" className="text-[13px] text-gray-600">{t("orders.filter")}</label>
          <select
            id="orders-status"
            value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}
            className="rounded-[8px] border border-gray-300 bg-white px-3 py-1.5 text-[13.5px]"
          >
            <option value="">{t("orders.filter.all")}</option>
            {[...ORDER_FLOW, "cancelled"].map((s) => <option key={s} value={s}>{t(`order.status.${s}`)}</option>)}
          </select>
          <button type="button" onClick={load} aria-label={t("data.retry")} className="rounded-[8px] border border-gray-300 p-1.5 text-gray-600 hover:bg-gray-50">
            <RefreshCw size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {state === "loading" && (
        <p className="mt-4 flex items-center gap-2 text-gray-500" role="status">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" /> {t("loading")}
        </p>
      )}

      {state === "error" && (
        <div className="mt-4 rounded-[10px] border border-amber-200 bg-amber-50 p-4 text-[13.5px] text-amber-900" role="alert">
          <p>{t(`checkout.err.${error}`)}</p>
          <button type="button" onClick={load} className={`${btnGhost} mt-3`}>{t("data.retry")}</button>
        </div>
      )}

      {state === "ready" && orders.length === 0 && (
        <div className="mt-3">
          <p className="text-gray-700">{status ? t("orders.noneFiltered") : t("profile.noOrders")}</p>
          <Link to="/category" className={`${btnGhost} mt-4`}>{t("profile.ov.browse")}</Link>
        </div>
      )}

      {state === "ready" && orders.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-gray-100">
            {orders.map((order) => {
              const overdue = isPaymentOverdue(order, now);
              return (
                <li key={order.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/commande/${order.id}`} className="text-[15px] font-semibold text-night hover:underline">
                        {t("order.number", { number: order.number })}
                      </Link>
                      <Badge tone={orderTone(order.status)}>{t(`order.status.${order.status}`)}</Badge>
                      <Badge tone={paymentTone(order.paymentStatus)}>{t(`order.paystatus.${order.paymentStatus}`)}</Badge>
                      {overdue && <Badge tone="danger">{t("orders.overdue")}</Badge>}
                      {order.refundPending && <Badge tone="warning">{t("orders.refundPending")}</Badge>}
                    </div>
                    <p className="mt-1 text-[13px] text-gray-600">
                      {fmtDate(lang, order.placedAt)} · {t("orders.items", { n: order.itemCount })}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <p className="text-[15px] font-semibold text-night">{formatPrice(moneyToNumber(order.total) ?? 0)}</p>
                    <Link to={`/commande/${order.id}`} className={btnGhost}>{t("orders.view")}</Link>
                    {canCancelOrder(order) && (
                      <button
                        type="button"
                        onClick={() => askCancel(order)}
                        disabled={cancelling === order.id}
                        className="rounded-[8px] border border-gray-300 px-4 py-2 text-[13.5px] font-medium text-gray-700 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
                      >
                        {cancelling === order.id ? t("form.sending") : t("orders.cancel")}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {info && info.totalPages > 1 && (
            <nav className="mt-4 flex flex-wrap items-center justify-between gap-3" aria-label={t("orders.pages")}>
              <p className="text-[13px] text-gray-600">{t("orders.count", { total: info.total })}</p>
              <ul className="flex items-center gap-1.5">
                {pages.map((p) => (
                  <li key={p}>
                    <button
                      type="button"
                      onClick={() => setPage(p)}
                      aria-current={p === info.page ? "page" : undefined}
                      className={`min-w-9 rounded-[8px] px-3 py-1.5 text-[13.5px] ${p === info.page ? "bg-night font-semibold text-white" : "border border-gray-300 text-gray-700 hover:bg-gray-50"}`}
                    >
                      {p}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
