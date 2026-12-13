import Link from "next/link";
import { redirect } from "next/navigation";
import { adminGet, adminGetOpt, can } from "@/lib/admin";
import { currentStaff } from "@/lib/staff";
import { ORDER_STATUS, ORDER_TONE, PAY_KIND, PAY_STATUS, PAY_TONE, fmtDate, money, type OrderListItem, type OrderStatus, type PayStatus, type PageInfo, type Money } from "@/lib/orders";
import { Badge, Card, FilterBar, PageHeader, Pagination, SearchInput, Table, inputCls, selectCls } from "@/components/ui/ui";
import { ActionForm } from "@/components/ui/client";
import { savePaymentSettings } from "./actions";

export const metadata = { title: "Commandes" };

type SP = { q?: string; status?: string; paymentStatus?: string; refundPending?: string; page?: string };
type PaySettings = {
  enabledMethodKinds: string[];
  windows: { mobileMoneyMinutes: number | null; bankTransferBusinessDays: number | null };
  cashOnDelivery: { maxAmount: Money | null; eligibleZoneCodes: string[] | null };
};

export default async function OrdersPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { me } = await currentStaff();
  const perms = me?.permissions ?? [];
  if (!can(perms, "orders:read")) redirect("/denied");
  const status = sp.status && sp.status in ORDER_STATUS ? (sp.status as OrderStatus) : undefined;
  const paymentStatus = sp.paymentStatus && sp.paymentStatus in PAY_STATUS ? (sp.paymentStatus as PayStatus) : undefined;
  const refundPending = sp.refundPending === "true" || sp.refundPending === "false" ? sp.refundPending : undefined;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const [list, settings] = await Promise.all([
    adminGet<{ items: OrderListItem[]; page: PageInfo }>("/admin/orders", "/orders", { query: { q: sp.q || undefined, status, paymentStatus, refundPending, page, pageSize: 25 } }),
    can(perms, "payments:read") ? adminGetOpt<PaySettings>("/admin/payment-settings", "/orders") : null,
  ]);
  const keep = { ...(sp.q ? { q: sp.q } : {}), ...(status ? { status } : {}), ...(paymentStatus ? { paymentStatus } : {}), ...(refundPending ? { refundPending } : {}) };
  const link = (p: number) => `/orders?${new URLSearchParams({ ...keep, page: String(p) })}`;
  const on = (k: string) => settings?.enabledMethodKinds.includes(k) ?? false;

  return (
    <div className="space-y-5">
      <PageHeader title="Commandes" subtitle="Commandes passées sur le site. Ouvrez-en une pour constater un paiement et la faire avancer." />
      <div data-guide="order-statuses" className="flex flex-wrap gap-2 text-sm">
        <Link href="/orders" className={!status ? "font-semibold text-night" : "text-link hover:underline"}>Toutes</Link>
        {(Object.keys(ORDER_STATUS) as OrderStatus[]).map((s) => (
          <Link key={s} href={`/orders?status=${s}`} className={status === s ? "font-semibold text-night" : "text-link hover:underline"}>{ORDER_STATUS[s]}</Link>
        ))}
      </div>
      <FilterBar reset={{ href: "/orders", show: Object.keys(keep).length > 0 }}>
        <SearchInput defaultValue={sp.q} placeholder="Numéro de commande, e-mail…" className="w-full sm:w-80" />
        {status && <input type="hidden" name="status" value={status} />}
        <select name="paymentStatus" defaultValue={paymentStatus ?? ""} aria-label="Statut du paiement" className={selectCls}>
          <option value="">Tous les paiements</option>
          {(Object.keys(PAY_STATUS) as PayStatus[]).map((s) => <option key={s} value={s}>{PAY_STATUS[s]}</option>)}
        </select>
        <select name="refundPending" defaultValue={refundPending ?? ""} aria-label="Remboursement" className={selectCls}>
          <option value="">Tous les remboursements</option>
          <option value="true">À traiter</option>
          <option value="false">Aucun en attente</option>
        </select>
      </FilterBar>
      <Table head={["Passée le", "Commande", "Client", "Total", "Paiement", "Statut", ""]} empty={list.items.length === 0 ? "Aucune commande pour l'instant." : undefined}>
        {list.items.map((o) => (
          <tr key={o.id} className="hover:bg-page">
            <td className="whitespace-nowrap px-4 py-3 text-slate">{fmtDate(o.placedAt)}</td>
            <td className="px-4 py-3"><Link href={`/orders/${o.id}`} className="font-medium text-night hover:underline">{o.number}</Link></td>
            <td className="px-4 py-3 text-slate">{o.customerEmail}</td>
            <td className="whitespace-nowrap px-4 py-3">{money(o.total)}</td>
            <td className="px-4 py-3"><Badge tone={PAY_TONE[o.paymentStatus]}>{PAY_STATUS[o.paymentStatus]}</Badge><span className="block text-xs text-slate">{PAY_KIND[o.paymentKind]}</span></td>
            <td className="px-4 py-3"><Badge tone={ORDER_TONE[o.status]}>{ORDER_STATUS[o.status]}</Badge></td>
            <td className="px-4 py-3 text-right"><Link href={`/orders/${o.id}`} className="text-link hover:underline">Ouvrir</Link></td>
          </tr>
        ))}
      </Table>
      <Pagination page={list.page.page} totalPages={Math.max(1, list.page.totalPages)} total={list.page.total} noun="commandes" href={link} />

      {settings && (
        <Card guide="order-payment-settings" title="Moyens de paiement des commandes" description="Les coordonnées bancaires et l'activation du Mobile Money se règlent dans Finance → Paiement des devis : elles servent aussi aux commandes.">
          {can(perms, "payments:settings") ? (
            <ActionForm action={savePaymentSettings} submit="Enregistrer">
              <fieldset className="flex flex-wrap gap-5 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" name="mobile_money" defaultChecked={on("mobile_money")} /> Mobile Money (CinetPay)</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="bank_transfer" defaultChecked={on("bank_transfer")} /> Virement bancaire</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="cash_on_delivery" defaultChecked={on("cash_on_delivery")} /> Paiement à la livraison</label>
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm">Délai de paiement Mobile Money (minutes)<input name="mobileMoneyMinutes" inputMode="numeric" defaultValue={settings.windows.mobileMoneyMinutes ?? ""} className={inputCls} /></label>
                <label className="text-sm">Délai de paiement d&apos;un virement (jours ouvrés)<input name="bankTransferBusinessDays" inputMode="numeric" defaultValue={settings.windows.bankTransferBusinessDays ?? ""} className={inputCls} /></label>
                <label className="text-sm">Paiement à la livraison : montant maximum (F CFA, vide = sans plafond)<input name="codMax" inputMode="numeric" defaultValue={settings.cashOnDelivery.maxAmount?.amount ?? ""} className={inputCls} /></label>
                <label className="text-sm">Paiement à la livraison : zones autorisées (codes séparés par des virgules, vide = toutes)<input name="codZones" defaultValue={(settings.cashOnDelivery.eligibleZoneCodes ?? []).join(", ")} className={inputCls} /></label>
              </div>
            </ActionForm>
          ) : (
            <p className="text-sm text-slate">Moyens activés : {settings.enabledMethodKinds.map((k) => PAY_KIND[k as keyof typeof PAY_KIND] ?? k).join(", ") || "aucun"}.</p>
          )}
        </Card>
      )}
    </div>
  );
}
