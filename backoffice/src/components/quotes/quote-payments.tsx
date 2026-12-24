"use client";
/* eslint-disable react/no-unescaped-entities -- textes français avec apostrophes */

import { Badge, inputCls } from "@/components/ui/ui";
import { ActionButton, ActionForm } from "@/components/ui/client";
import { money } from "@/lib/quote-calc";
import { checkQuotePayment, confirmQuotePayment, recordQuotePaymentAccounting, rejectQuotePayment } from "@/app/(admin)/quotes/payment-actions";

export type AdminQuotePayment = {
  id: string; requestId: string; quoteNumber: string; dueKind: "deposit" | "total"; method: "mobile_money" | "bank_transfer";
  status: "pending" | "awaiting_confirmation" | "succeeded" | "failed" | "cancelled"; amount: number; currency: string;
  customerEmail: string; customerName: string; provider: string | null; providerTransactionId: string | null; payerPhone: string | null;
  failureReason: string | null; note: string | null; operationId: string | null; decidedBy: string | null; createdAt: string; settledAt: string | null;
};

const STATUS: Record<AdminQuotePayment["status"], [string, "ok" | "warn" | "off" | "info" | "danger"]> = {
  pending: ["En attente du paiement", "info"],
  awaiting_confirmation: ["Virement à confirmer", "warn"],
  succeeded: ["Payé", "ok"],
  failed: ["Échoué", "danger"],
  cancelled: ["Abandonné", "off"],
};
const METHOD = { mobile_money: "Mobile Money", bank_transfer: "Virement" } as const;
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const today = () => new Date().toISOString().slice(0, 10);
const lab = "block text-xs font-semibold uppercase tracking-wide text-slate";

type Props = { requestId: string; payments: AdminQuotePayment[]; due: number; canReconcile: boolean; canAccount: boolean };

/** Paiements du devis : suivi, confirmation des virements, relance de l'agrégateur, inscription en comptabilité. */
export default function QuotePayments({ requestId, payments, due, canReconcile, canAccount }: Props) {
  const paid = payments.filter((p) => p.status === "succeeded").reduce((s, p) => s + p.amount, 0);
  const left = Math.max(0, due - paid);
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 gap-3 text-sm">
        <div className="rounded-lg bg-page p-3"><dt className={lab}>À payer</dt><dd className="mt-1 font-semibold tabular-nums text-night">{money(due)}</dd></div>
        <div className="rounded-lg bg-page p-3"><dt className={lab}>Encaissé</dt><dd className="mt-1 font-semibold tabular-nums text-[#007a52]">{money(paid)}</dd></div>
        <div className="rounded-lg bg-page p-3"><dt className={lab}>Reste</dt><dd className="mt-1 font-semibold tabular-nums text-night">{money(left)}</dd></div>
      </dl>
      {paid > due && <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">Le client a payé plus que le montant dû ({money(paid - due)} de trop) : prévoyez un remboursement ou un avoir.</p>}
      {payments.length === 0 ? <p className="text-sm text-slate">Aucun paiement pour ce devis.</p> : (
        <ul className="divide-y divide-line">
          {payments.map((p) => {
            const [label, tone] = STATUS[p.status];
            return (
              <li key={p.id} className="space-y-3 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <Badge tone={tone}>{label}</Badge>
                  <span className="font-semibold tabular-nums text-night">{money(p.amount)}</span>
                  <span className="text-slate">{METHOD[p.method]} · {p.dueKind === "deposit" ? "acompte" : "total"} · {when(p.createdAt)}</span>
                  {p.settledAt && <span className="text-slate">· reçu le {when(p.settledAt)}</span>}
                </div>
                {(p.providerTransactionId || p.payerPhone || p.failureReason || p.note) && (
                  <dl className="grid gap-1 text-xs text-slate sm:grid-cols-2">
                    {p.providerTransactionId && <div><dt className="inline">Transaction {p.provider ?? ""} : </dt><dd className="inline font-mono text-night">{p.providerTransactionId}</dd></div>}
                    {p.payerPhone && <div><dt className="inline">Payeur : </dt><dd className="inline text-night">{p.payerPhone}</dd></div>}
                    {p.failureReason && <div><dt className="inline">Motif : </dt><dd className="inline text-night">{p.failureReason}</dd></div>}
                    {p.note && <div><dt className="inline">Note : </dt><dd className="inline text-night">{p.note}</dd></div>}
                  </dl>
                )}
                <div className="flex flex-wrap items-start gap-2">
                  {p.method === "mobile_money" && (p.status === "pending" || p.status === "cancelled" || p.status === "failed") && (
                    <ActionButton action={checkQuotePayment.bind(null, p.id, requestId)} label="Vérifier auprès de CinetPay" variant="ghost" />
                  )}
                  {p.status === "succeeded" && !p.operationId && canAccount && (
                    <ActionButton action={recordQuotePaymentAccounting.bind(null, p.id, requestId)} label="Inscrire en comptabilité" variant="ghost" />
                  )}
                  {p.status === "succeeded" && p.operationId && <a href={`/finance/operations/${p.operationId}`} className="text-sm text-link hover:underline">Voir l'opération comptable</a>}
                </div>
                {p.status === "awaiting_confirmation" && canReconcile && (
                  <div className="grid gap-3 rounded-lg border border-line p-3 md:grid-cols-2">
                    <ActionForm action={confirmQuotePayment.bind(null, p.id, requestId)} submit="Confirmer la réception" className="space-y-2">
                      <p className="text-sm text-night">Le virement de <strong>{money(p.amount)}</strong> (réf. {p.quoteNumber}) apparaît sur le relevé ?</p>
                      <label className="block text-sm font-medium text-night">Reçu le<input type="date" name="receivedOn" required max={today()} defaultValue={today()} className={inputCls} /></label>
                      <label className="block text-sm font-medium text-night">Note (facultatif)<input name="note" maxLength={500} className={inputCls} placeholder="ex. relevé SGBCI du 8 déc." /></label>
                    </ActionForm>
                    <ActionForm action={rejectQuotePayment.bind(null, p.id, requestId)} submit="Refuser" className="space-y-2">
                      <p className="text-sm text-night">Virement introuvable ou montant erroné ?</p>
                      <label className="block text-sm font-medium text-night">Raison (visible de l'équipe)<textarea name="reason" required minLength={3} maxLength={500} rows={3} className={inputCls} /></label>
                    </ActionForm>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
