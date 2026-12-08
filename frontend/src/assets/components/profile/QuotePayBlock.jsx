import { useState } from "react";
import { Banknote, CheckCircle2, Clock, Copy, Smartphone } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { useNotify } from "../../configurations/notificationContext.js";
import { useAuth } from "../../store/authStore.js";
import { badge, btnDark, btnGhost, btnPrimary, fmtDate } from "./ui.js";

// Le paiement se fait TOUJOURS en francs CFA, quelle que soit la devise d'affichage choisie sur le site.
const xof = (lang, n) => `${new Intl.NumberFormat(lang).format(n)} F CFA`;

const STATUS_TONE = {
  pending: "bg-blue-50 text-blue-800",
  awaiting_confirmation: "bg-amber-50 text-amber-800",
  succeeded: "bg-green-50 text-green-800",
  failed: "bg-red-50 text-red-700",
  cancelled: "bg-gray-100 text-gray-600",
};

/** Message d'erreur d'un démarrage de paiement, selon le statut HTTP documenté au contrat. */
function startError(t, r) {
  if (r.status === 503) return t("pay.err.provider");
  if (r.status === 409) return t("pay.err.conflict");
  if (r.status === 422) return t("pay.err.refused");
  if (r.status === 429) return t("pay.err.throttle");
  return t("pay.err.generic");
}

/**
 * Bloc « Payer » d'un devis reçu : moyens autorisés par le devis, coordonnées bancaires, historique.
 * @param {{ requestId: string, quoteNumber: string, state: any, onChanged: () => void }} props
 */
export default function QuotePayBlock({ requestId, quoteNumber, state, onChanged }) {
  const { t, lang } = useI18n();
  const notify = useNotify();
  const call = useAuth((s) => s.call);
  const [busy, setBusy] = useState(null);
  const [showBank, setShowBank] = useState(false);
  const opt = (m) => state.options?.find((o) => o.method === m);
  const mm = opt("mobile_money");
  const bt = opt("bank_transfer");
  const awaitingTransfer = state.payments?.some((p) => p.method === "bank_transfer" && p.status === "awaiting_confirmation");

  const start = async (method) => {
    setBusy(method);
    try {
      const r = await call(`/me/quote-requests/${requestId}/payments`, { method: "POST", body: { method } });
      if (!r.ok) { notify(startError(t, r), "error"); return; }
      if (method === "mobile_money" && r.data?.redirectUrl) { window.location.assign(r.data.redirectUrl); return; }
      notify(t("pay.bank.declared"), "success");
      setShowBank(false);
      onChanged();
    } finally {
      setBusy(null);
    }
  };
  const copy = async (v) => {
    try { await navigator.clipboard.writeText(v); notify(t("pay.copied"), "success"); } catch { /* presse-papiers refusé : la valeur reste lisible */ }
  };
  const reason = (o) => t(`pay.unavailable.${o.unavailableReason ?? "not_configured"}`);

  return (
    <div className="mt-4 rounded-[10px] border border-gray-200 bg-white p-4" aria-labelledby={`pay-${requestId}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={`pay-${requestId}`} className="text-[16px] font-semibold text-night">{t(state.dueKind === "deposit" ? "pay.title.deposit" : "pay.title.total")}</h3>
        <p className="text-sm text-gray-600">
          {t("pay.due")} <strong className="tabular-nums text-night">{xof(lang, state.amountDue)}</strong>
          {state.paid > 0 && <> · {t("pay.paid")} <strong className="tabular-nums text-green-800">{xof(lang, state.paid)}</strong></>}
        </p>
      </div>

      {state.status === "paid" && <p className="mt-3 flex items-center gap-2 font-medium text-green-800"><CheckCircle2 size={18} aria-hidden="true" /> {t("pay.status.paid")}</p>}
      {state.status === "processing" && <p className="mt-3 flex items-center gap-2 text-amber-800"><Clock size={18} aria-hidden="true" /> {t(awaitingTransfer ? "pay.status.transfer" : "pay.status.processing")}</p>}
      {state.status === "due" && state.expired && <p className="mt-3 text-gray-700">{t("pay.expired")}</p>}

      {state.status === "due" && !state.expired && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-gray-700">{t("pay.remaining", { amount: xof(lang, state.remaining) })}</p>
          <div className="flex flex-wrap gap-2.5">
            {mm?.available && (
              <button type="button" className={btnPrimary} disabled={busy !== null} onClick={() => start("mobile_money")}>
                <Smartphone size={17} aria-hidden="true" /> {busy === "mobile_money" ? t("pay.redirecting") : t("pay.mm.cta")}
              </button>
            )}
            {bt?.available && state.bankTransfer && (
              <button type="button" className={btnDark} aria-expanded={showBank} onClick={() => setShowBank(!showBank)}>
                <Banknote size={17} aria-hidden="true" /> {t("pay.bank.cta")}
              </button>
            )}
          </div>
          {mm && !mm.available && <p className="text-sm text-gray-600">{t("pay.mm.name")} : {reason(mm)}</p>}
          {bt && !bt.available && <p className="text-sm text-gray-600">{t("pay.bank.name")} : {reason(bt)}</p>}
          {mm?.available && <p className="text-xs text-gray-500">{t("pay.mm.help")}</p>}

          {showBank && state.bankTransfer && (
            <div className="rounded-[8px] bg-gray-50 p-4">
              <p className="text-sm text-gray-700">{t("pay.bank.intro", { amount: xof(lang, state.remaining) })}</p>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                {[
                  ["pay.bank.holder", state.bankTransfer.accountHolder],
                  ["pay.bank.bank", state.bankTransfer.bankName],
                  ["pay.bank.iban", state.bankTransfer.iban],
                  ["pay.bank.bic", state.bankTransfer.bic],
                  ["pay.bank.account", state.bankTransfer.accountNumber],
                  ["pay.bank.reference", state.bankTransfer.reference || quoteNumber],
                  ["pay.bank.amount", xof(lang, state.remaining)],
                ].filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-2 rounded-[6px] bg-white px-3 py-2">
                    <div className="min-w-0"><dt className="text-xs text-gray-500">{t(k)}</dt><dd className="break-all font-mono text-night">{v}</dd></div>
                    <button type="button" onClick={() => copy(v)} className="shrink-0 rounded p-1.5 text-gray-500 hover:bg-gray-100 hover:text-night" aria-label={t("pay.copy", { what: t(k) })}><Copy size={15} aria-hidden="true" /></button>
                  </div>
                ))}
              </dl>
              {state.bankTransfer.instructions && <p className="mt-3 whitespace-pre-line text-sm text-gray-700">{state.bankTransfer.instructions}</p>}
              <p className="mt-3 text-xs text-gray-500">{t("pay.bank.after")}</p>
              <button type="button" className={`${btnGhost} mt-3`} disabled={busy !== null}
                onClick={() => { if (window.confirm(t("pay.bank.confirm", { amount: xof(lang, state.remaining) }))) start("bank_transfer"); }}>
                {busy === "bank_transfer" ? t("loading") : t("pay.bank.done")}
              </button>
            </div>
          )}
        </div>
      )}

      {state.payments?.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-gray-600 hover:text-night">{t("pay.history", { n: state.payments.length })}</summary>
          <ul className="mt-2 divide-y divide-gray-100">
            {state.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className={`${badge} ${STATUS_TONE[p.status] ?? STATUS_TONE.cancelled}`}>{t(`pay.p.${p.status}`)}</span>
                <span className="tabular-nums font-medium text-night">{xof(lang, p.amount)}</span>
                <span className="text-gray-600">{t(p.method === "mobile_money" ? "pay.mm.name" : "pay.bank.name")} · {fmtDate(lang, p.settledAt ?? p.createdAt, { dateStyle: "medium", timeStyle: "short" })}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
