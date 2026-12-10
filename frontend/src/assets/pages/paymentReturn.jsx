import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import { usePrivatePage } from "../lib/seo.js";
import { useAuth } from "../store/authStore.js";
import { useI18n } from "../i18n/i18nContext.js";
import { btnDark, btnGhost, card } from "../components/profile/ui.js";

// Relectures automatiques pendant que l'opérateur Mobile Money confirme : 6 × 5 s, puis la main passe au client.
const TRIES = 6;
const DELAY_MS = 5000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Retour de la page de paiement Mobile Money (CinetPay) : relit l'état du paiement auprès du serveur, jamais depuis l'URL. */
export default function PaymentReturn() {
  const { t, lang } = useI18n();
  const { status, call } = useAuth();
  const [params] = useSearchParams();
  const id = params.get("p") ?? "";
  const [payment, setPayment] = useState(undefined); // undefined = lecture en cours, null = introuvable
  const [tries, setTries] = useState(0);
  const timer = useRef(null);
  usePrivatePage(t("pay.return.title"));

  useEffect(() => {
    if (status !== "authenticated" || !UUID.test(id)) return undefined;
    let live = true;
    call(`/me/quote-payments/${id}/check`, { method: "POST" }).then((r) => {
      if (!live) return;
      setPayment(r.ok ? r.data : r.status === 404 || r.status === 403 ? null : (prev) => prev ?? { status: "pending" });
      if (r.ok && r.data.status === "pending" && tries + 1 < TRIES) timer.current = setTimeout(() => setTries((n) => n + 1), DELAY_MS);
    });
    return () => { live = false; clearTimeout(timer.current); };
  }, [status, id, call, tries]);

  if (status === "unknown") return <div className="flex min-h-[50vh] items-center justify-center text-gray-500" role="status">{t("loading")}</div>;
  if (status === "anonymous") return <Navigate to="/sign" replace />;

  const s = !UUID.test(id) ? "missing" : payment === undefined ? "loading" : payment === null ? "missing" : payment.status;
  const view = {
    loading: [Loader2, "text-gray-500 animate-spin", "pay.return.loading"],
    pending: [Clock, "text-amber-600", tries + 1 >= TRIES ? "pay.return.slow" : "pay.return.pending"],
    succeeded: [CheckCircle2, "text-green-600", "pay.return.ok"],
    failed: [XCircle, "text-red-600", "pay.return.failed"],
    cancelled: [XCircle, "text-gray-500", "pay.return.cancelled"],
    awaiting_confirmation: [Clock, "text-amber-600", "pay.status.transfer"],
    missing: [XCircle, "text-gray-500", "pay.return.missing"],
  }[s] ?? [Clock, "text-amber-600", "pay.return.pending"];
  const [Icon, tone, key] = view;

  return (
    <div className="mx-auto mt-6 w-full max-w-[620px] px-2.5 pb-10">
      <section className={`${card} text-center`} aria-live="polite">
        <Icon size={48} className={`mx-auto ${tone}`} aria-hidden="true" />
        <h1 className="mt-3 text-[22px] font-semibold text-night">{t(key)}</h1>
        {payment?.amount > 0 && <p className="mt-2 text-gray-700 tabular-nums">{new Intl.NumberFormat(lang).format(payment.amount)} F CFA</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          {s === "pending" && tries + 1 >= TRIES && <button type="button" className={btnGhost} onClick={() => setTries(0)}>{t("pay.return.retry")}</button>}
          <Link to="/profil#devis" className={btnDark}>{t("pay.return.back")}</Link>
        </div>
      </section>
    </div>
  );
}
