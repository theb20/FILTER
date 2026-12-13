import { redirect } from "next/navigation";
import { adminGet, can } from "@/lib/admin";
import { currentStaff } from "@/lib/staff";
import {
  INTENT_STATUS, NEXT, ORDER_STATUS, ORDER_TONE, PAY_KIND, PAY_STATUS, PAY_TONE, REASONS, TRANSITION_LABEL, fmtDate, money,
  type Address, type OrderAdmin,
} from "@/lib/orders";
import { Badge, Card, PageHeader, inputCls, selectCls } from "@/components/ui/ui";
import { ActionForm } from "@/components/ui/client";
import { addNote, markPaid, transition } from "../actions";

export const metadata = { title: "Commande" };

function AddressBlock({ a }: { a: Address }) {
  return (
    <p className="text-sm leading-6 text-slate">
      {a.contactName && <span className="block font-medium text-night">{a.contactName}</span>}
      {a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />
      {[a.postalCode, a.city, a.region].filter(Boolean).join(" ")} · {a.country}
      {a.phone && <span className="block">{a.phone}</span>}
    </p>
  );
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { me } = await currentStaff();
  const perms = me?.permissions ?? [];
  if (!can(perms, "orders:read")) redirect("/denied");
  const o = await adminGet<OrderAdmin>(`/admin/orders/${id}`, `/orders/${id}`);
  const canWrite = can(perms, "orders:write");
  const canReconcile = can(perms, "payments:reconcile");
  const today = new Date().toISOString().slice(0, 10);
  // Paiements constatables à la main : virement annoncé ou paiement à la livraison, encore ouverts.
  const manual = o.payments.filter((p) => (p.kind === "bank_transfer" || p.kind === "cash_on_delivery") && (p.status === "requires_action" || p.status === "processing"));

  return (
    <div className="space-y-5">
      <PageHeader title={`Commande ${o.number}`} subtitle={`Passée le ${fmtDate(o.placedAt)} · ${o.customerEmail ?? ""}`} breadcrumb={[{ label: "Commandes", href: "/orders" }, { label: o.number }]} />
      <div className="flex flex-wrap gap-2">
        <Badge tone={ORDER_TONE[o.status]}>{ORDER_STATUS[o.status]}</Badge>
        <Badge tone={PAY_TONE[o.paymentStatus]}>Paiement : {PAY_STATUS[o.paymentStatus]}</Badge>
        <Badge tone="info">{PAY_KIND[o.paymentMethod.kind]}</Badge>
        {o.refundPending && <Badge tone="danger">Remboursement à faire</Badge>}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card guide="order-items" title="Articles">
            <ul className="divide-y divide-line text-sm">
              {o.lines.map((l) => (
                <li key={l.productId} className="flex justify-between gap-3 py-2">
                  <span><span className="font-medium text-night">{l.name}</span><span className="block text-xs text-slate">{l.sku} · {l.quantity} × {money(l.unitPrice)}</span></span>
                  <span className="whitespace-nowrap">{money(l.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between"><dt>Sous-total</dt><dd>{money(o.totals.subtotal)}</dd></div>
              {o.totals.promoDiscount.amount !== "0" && <div className="flex justify-between"><dt>Remise {o.promoCode ?? ""}</dt><dd>−{money(o.totals.promoDiscount)}</dd></div>}
              <div className="flex justify-between"><dt>Livraison</dt><dd>{o.totals.freeShipping ? "Offerte" : money(o.totals.shipping)}</dd></div>
              <div className="flex justify-between"><dt>TVA ({o.totals.taxRateBp / 100} %)</dt><dd>{money(o.totals.tax)}</dd></div>
              <div className="flex justify-between font-semibold text-night"><dt>Total TTC</dt><dd>{money(o.totals.totalInclTax)}</dd></div>
            </dl>
          </Card>

          <Card guide="order-payments" title="Paiements">
            {o.payments.length === 0 ? (
              <p className="text-sm text-slate">Aucun paiement initié par le client pour l&apos;instant.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {o.payments.map((p) => (
                  <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{PAY_KIND[p.kind]} · {money(p.amount)}<span className="block text-xs text-slate">{fmtDate(p.createdAt)}</span></span>
                    <Badge tone={p.status === "succeeded" ? "ok" : p.status === "requires_action" || p.status === "processing" ? "warn" : "off"}>{INTENT_STATUS[p.status] ?? p.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
            {canReconcile && o.paymentStatus === "pending" && manual.map((p) => (
              <div key={p.id} className="mt-4 rounded-lg border border-line p-4">
                <p className="mb-3 text-sm font-medium text-night">{p.kind === "bank_transfer" ? "Constater le virement reçu" : "Constater le paiement à la livraison"}</p>
                <ActionForm action={markPaid.bind(null, o.id, p.id, p.amount.currency)} submit="Marquer payé">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-sm">Montant reçu (F CFA)<input name="amount" inputMode="numeric" required defaultValue={p.amount.amount} className={inputCls} /></label>
                    <label className="text-sm">Reçu le<input name="receivedOn" type="date" required max={today} defaultValue={today} className={inputCls} /></label>
                    {p.kind === "bank_transfer" && <label className="text-sm">Référence du relevé (facultatif)<input name="bankReference" className={inputCls} /></label>}
                    <label className="text-sm">Note (facultatif)<input name="note" className={inputCls} /></label>
                  </div>
                </ActionForm>
              </div>
            ))}
          </Card>

          <Card guide="order-history" title="Historique">
            <ul className="space-y-1.5 text-sm text-slate">
              {o.history.map((h, i) => (
                <li key={i}>{fmtDate(h.at)} — {h.kind === "payment" ? "Paiement" : "Commande"} : {h.from ? `${h.from} → ` : ""}{h.to}{h.reason ? ` (${REASONS[h.reason] ?? h.reason})` : ""}{h.note ? ` · ${h.note}` : ""} <span className="text-xs">({h.actor})</span></li>
              ))}
              {o.notes.map((n, i) => <li key={`n${i}`}>{fmtDate(n.at)} — Note : {n.text}</li>)}
            </ul>
            {canWrite && (
              <ActionForm action={addNote.bind(null, o.id)} submit="Ajouter la note" className="mt-4 space-y-3">
                <input name="text" maxLength={1000} placeholder="Note interne (invisible du client)" className={inputCls} />
              </ActionForm>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          {canWrite && NEXT[o.status].length > 0 && (
            <Card guide="order-transition" title="Faire avancer la commande">
              <div className="space-y-4">
                {NEXT[o.status].map((to) => (
                  <ActionForm key={to} action={transition.bind(null, o.id, to)} submit={TRANSITION_LABEL[to]} className="space-y-2 border-b border-line pb-4 last:border-0">
                    {to === "cancelled" && (
                      <select name="reason" defaultValue="" className={`${selectCls} w-full`}>
                        <option value="" disabled>Motif d&apos;annulation…</option>
                        {Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    )}
                    <input name="note" placeholder="Note (facultatif)" className={inputCls} />
                  </ActionForm>
                ))}
                {o.status === "placed" && o.paymentStatus !== "paid" && o.paymentMethod.kind !== "cash_on_delivery" && (
                  <p className="text-xs text-slate">Une commande prépayée ne peut être préparée qu&apos;une fois payée.</p>
                )}
              </div>
            </Card>
          )}
          <div data-guide="order-addresses" className="space-y-5">
            <Card title="Livraison"><AddressBlock a={o.shippingAddress} /></Card>
            <Card title="Facturation"><AddressBlock a={o.billingAddress} /></Card>
          </div>
          {(o.note || o.customerReference) && (
            <Card guide="order-customer-message" title="Message du client">
              {o.customerReference && <p className="text-sm text-slate">Référence : {o.customerReference}</p>}
              {o.note && <p className="text-sm text-slate">{o.note}</p>}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
