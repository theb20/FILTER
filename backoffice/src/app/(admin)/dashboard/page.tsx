import Link from "next/link";
import { Building2, FilePenLine, PackageCheck, PackagePlus, ScrollText, ShieldAlert, Users, UserCog, ArrowRight, type LucideIcon } from "lucide-react";
import { adminGet, can } from "@/lib/admin";
import { currentStaff } from "@/lib/staff";
import { quoteStatusCounts } from "@/lib/quote-counts";
import { fmtMoney } from "@/lib/money";
import { ORDER_STATUS, PAY_STATUS, type OrderStatus, type PayStatus } from "@/lib/orders";
import { QUOTE_STATUS, type QuoteStatus } from "@/lib/quotes";
import { Card, PageHeader, StatCard } from "@/components/ui/ui";
import type { CustomerPage, FinOperationPage, StaffPage } from "@/lib/types";

export const metadata = { title: "Tableau de bord" };

type OperationItem = { label: string; count: number; href: string };
type OperationSection = { title: string; description?: string; items: OperationItem[] };
type DashboardKpi = {
  label: string; value: string | number; hint: string; href: string; alert?: boolean;
  chartLabel?: string;
  chart: { label: string; value: number; displayValue?: string; color?: "blue" | "green" | "amber" | "red" | "slate" }[];
};

// Compteur = le total d'une liste d'une seule ligne (l'endpoint d'aperçu n'existe pas encore).
const count = async <T extends { page: { total: number } }>(path: string, returnTo: string, query: Record<string, string | number | undefined> = {}) =>
  (await adminGet<T>(path, returnTo, { query: { ...query, page: 1, pageSize: 1 } })).page.total;

const countStatuses = async <T extends string>(
  path: string,
  returnTo: string,
  statuses: readonly T[],
  filter: "status" | "paymentStatus" = "status",
) => {
  const entries = await Promise.all(statuses.map(async (status) => [
    status,
    await count<{ page: { total: number } }>(path, returnTo, { [filter]: status }),
  ] as const));
  return entries.reduce((result, [status, total]) => {
    result[status] = total;
    return result;
  }, {} as Record<T, number>);
};

const hour = () => new Date().getHours();
const greeting = () => (hour() < 18 ? "Bonjour" : "Bonsoir");
const percentage = (part: number, total: number) =>
  total === 0 ? "—" : new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 }).format(part / total);

export default async function DashboardPage() {
  const { me } = await currentStaff();
  const perms = me?.permissions ?? [];
  const sales = can(perms, "customers:read");
  const catalog = can(perms, "catalog:read");
  const admin = can(perms, "admin:read");
  const orders = can(perms, "orders:read");
  const quotes = can(perms, "quotes:read");
  const finance = can(perms, "finance:read");
  const monthEnd = new Date().toISOString().slice(0, 10);
  const monthStart = `${monthEnd.slice(0, 7)}-01`;

  const [companyStatuses, customerStatuses, customers, productStatuses, staff, orderStatuses, quoteSummary, entryStatuses, paymentStatuses, refundsPending, monthIncome, monthExpenses] = await Promise.all([
    sales ? countStatuses<"pending" | "approved" | "rejected">("/admin/companies", "/dashboard", ["pending", "approved", "rejected"]) : null,
    sales ? countStatuses<"active" | "suspended">("/admin/customers", "/dashboard", ["active", "suspended"]) : null,
    sales ? count<CustomerPage>("/admin/customers", "/dashboard") : null,
    catalog ? countStatuses<"draft" | "review" | "active" | "archived">("/admin/products", "/dashboard", ["draft", "review", "active", "archived"]) : null,
    admin ? count<StaffPage>("/admin/staff-users", "/dashboard") : null,
    orders ? countStatuses<OrderStatus>("/admin/orders", "/dashboard", Object.keys(ORDER_STATUS) as OrderStatus[]) : null,
    quotes ? quoteStatusCounts("/dashboard") : null,
    finance ? countStatuses<"draft" | "posted">("/admin/finance/entries", "/dashboard", ["draft", "posted"]) : null,
    orders ? countStatuses<PayStatus>("/admin/orders", "/dashboard", Object.keys(PAY_STATUS) as PayStatus[], "paymentStatus") : null,
    orders ? count<{ page: { total: number } }>("/admin/orders", "/dashboard", { refundPending: "true" }) : null,
    finance ? adminGet<FinOperationPage>("/admin/finance/operations", "/dashboard", { query: { page: 1, pageSize: 1, kind: "income", status: "recorded", from: monthStart, to: monthEnd } }) : null,
    finance ? adminGet<FinOperationPage>("/admin/finance/operations", "/dashboard", { query: { page: 1, pageSize: 1, kind: "expense", status: "recorded", from: monthStart, to: monthEnd } }) : null,
  ]);
  const pending = companyStatuses?.pending ?? null;
  const drafts = productStatuses?.draft ?? null;
  const review = productStatuses?.review ?? null;
  const active = productStatuses?.active ?? null;
  const productTotal = productStatuses ? Object.values(productStatuses).reduce((total, value) => total + value, 0) : null;
  const orderTotal = orderStatuses ? Object.values(orderStatuses).reduce((total, value) => total + value, 0) : null;
  const liveOrders = orderStatuses
    ? orderStatuses.placed + orderStatuses.preparing + orderStatuses.shipped + orderStatuses.delivered
    : null;
  const quoteHint = quoteSummary
    ? quoteSummary.truncated
      ? `Parmi les ${quoteSummary.loaded} demandes récentes (${quoteSummary.total} au total)`
      : "Sur l'ensemble des demandes"
    : "";
  const amountValue = (value: string | number | undefined) => {
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : 0;
  };

  const kpis: DashboardKpi[] = [];
  if (companyStatuses) {
    const decided = companyStatuses.approved + companyStatuses.rejected;
    const chart = [
      { label: "Approuvées", value: companyStatuses.approved, color: "green" as const },
      { label: "En attente", value: companyStatuses.pending, color: "amber" as const },
      { label: "Rejetées", value: companyStatuses.rejected, color: "red" as const },
    ];
    kpis.push({ label: "Taux d’approbation", value: percentage(companyStatuses.approved, decided), hint: "Parmi les dossiers déjà décidés", href: "/companies?status=approved", chart });
    kpis.push({ label: "Entreprises rejetées", value: companyStatuses.rejected, hint: "Dossiers ayant reçu une décision négative", href: "/companies?status=rejected", chart });
  }
  if (customerStatuses) {
    const chart = [
      { label: "Actifs", value: customerStatuses.active, color: "green" as const },
      { label: "Suspendus", value: customerStatuses.suspended, color: "red" as const },
    ];
    kpis.push({ label: "Clients actifs", value: customerStatuses.active, hint: "Comptes actuellement actifs", href: "/customers?status=active", chart });
    kpis.push({ label: "Clients suspendus", value: customerStatuses.suspended, hint: "Comptes actuellement suspendus", href: "/customers?status=suspended", alert: customerStatuses.suspended > 0, chart });
  }
  if (productStatuses && productTotal !== null) {
    const chart = [
      { label: "Publiés", value: productStatuses.active, color: "green" as const },
      { label: "À valider", value: productStatuses.review, color: "amber" as const },
      { label: "Brouillons", value: productStatuses.draft, color: "blue" as const },
      { label: "Archivés", value: productStatuses.archived, color: "slate" as const },
    ];
    kpis.push({ label: "Produits au catalogue", value: productTotal, hint: "Tous les statuts confondus", href: "/products", chart });
    kpis.push({ label: "Taux de publication", value: percentage(productStatuses.active, productTotal), hint: "Produits publiés sur le catalogue total", href: "/products?status=active", chart });
    kpis.push({ label: "Produits à valider", value: productStatuses.review, hint: "En attente de validation avant publication", href: "/products?status=review", alert: productStatuses.review > 0, chart });
    kpis.push({ label: "Produits brouillons", value: productStatuses.draft, hint: "À compléter ou à soumettre", href: "/products?status=draft", chart });
  }
  if (orderStatuses && orderTotal !== null) {
    const chart = (Object.keys(ORDER_STATUS) as OrderStatus[]).map((status) => ({
      label: ORDER_STATUS[status],
      value: orderStatuses[status],
      color: status === "delivered" ? "green" as const : status === "cancelled" ? "red" as const : status === "preparing" ? "amber" as const : "blue" as const,
    }));
    kpis.push({ label: "Commandes à accepter", value: orderStatuses.placed, hint: "Nécessitent une première prise en charge", href: "/orders?status=placed", alert: orderStatuses.placed > 0, chart });
    kpis.push({ label: "Commandes en préparation", value: orderStatuses.preparing, hint: "À préparer ou à expédier", href: "/orders?status=preparing", chart });
    kpis.push({ label: "Expéditions en cours", value: orderStatuses.shipped, hint: "Commandes expédiées, pas encore livrées", href: "/orders?status=shipped", chart });
    kpis.push({ label: "Taux de livraison", value: percentage(orderStatuses.delivered, liveOrders ?? 0), hint: "Livrées parmi les commandes non annulées", href: "/orders?status=delivered", chart });
    kpis.push({ label: "Taux d’annulation", value: percentage(orderStatuses.cancelled, orderTotal), hint: "Commandes annulées sur le total", href: "/orders?status=cancelled", chart });
  }
  if (paymentStatuses) {
    const chart = (Object.keys(PAY_STATUS) as PayStatus[]).map((status) => ({
      label: PAY_STATUS[status],
      value: paymentStatuses[status],
      color: status === "paid" ? "green" as const : status === "failed" ? "red" as const : status === "pending" ? "amber" as const : "slate" as const,
    }));
    kpis.push({ label: "Paiements en attente", value: paymentStatuses.pending, hint: "Paiement attendu ou en cours de confirmation", href: "/orders?paymentStatus=pending", alert: paymentStatuses.pending > 0, chart });
    kpis.push({ label: "Paiements échoués", value: paymentStatuses.failed, hint: "À vérifier ou à résoudre avec le client", href: "/orders?paymentStatus=failed", alert: paymentStatuses.failed > 0, chart });
  }
  if (refundsPending !== null) {
    const chart = orderTotal === null ? [{ label: "À traiter", value: refundsPending, color: "amber" as const }] : [
      { label: "À traiter", value: refundsPending, color: "amber" as const },
      { label: "Total commandes", value: orderTotal, color: "blue" as const },
    ];
    kpis.push({ label: "Remboursements à traiter", value: refundsPending, hint: "Commandes avec un remboursement en attente", href: "/orders?refundPending=true", alert: refundsPending > 0, chartLabel: "En attente vs total", chart });
  }
  if (quoteSummary) {
    const quoteBacklog = quoteSummary.counts.new + quoteSummary.counts.in_progress;
    const chart = (Object.keys(QUOTE_STATUS) as QuoteStatus[]).map((status) => ({
      label: QUOTE_STATUS[status],
      value: quoteSummary.counts[status],
      color: status === "quoted" ? "green" as const : status === "new" ? "amber" as const : status === "closed" ? "slate" as const : "blue" as const,
    }));
    kpis.push({ label: "Demandes de devis à traiter", value: quoteBacklog, hint: `${quoteHint} · nouvelles ou en cours`, href: "/quotes?status=new", alert: quoteBacklog > 0, chart });
    kpis.push({ label: "Devis envoyés", value: quoteSummary.counts.quoted, hint: `${quoteHint} · statut « devis envoyé »`, href: "/quotes?status=quoted", chart });
  }
  if (monthIncome) {
    const chart = [
      { label: "Revenus", value: amountValue(monthIncome.totalGross), displayValue: fmtMoney(monthIncome.totalGross, monthIncome.currency), color: "green" as const },
      { label: "Dépenses", value: amountValue(monthExpenses?.totalGross), displayValue: monthExpenses ? fmtMoney(monthExpenses.totalGross, monthExpenses.currency) : "—", color: "red" as const },
    ];
    kpis.push({ label: "Revenus comptabilisés ce mois", value: fmtMoney(monthIncome.totalGross, monthIncome.currency), hint: `Du ${monthStart} au ${monthEnd}`, href: `/finance/operations?kind=income&status=recorded&from=${monthStart}&to=${monthEnd}`, chartLabel: "Comparaison mensuelle", chart });
  }
  if (monthExpenses) {
    const chart = [
      { label: "Revenus", value: amountValue(monthIncome?.totalGross), displayValue: monthIncome ? fmtMoney(monthIncome.totalGross, monthIncome.currency) : "—", color: "green" as const },
      { label: "Dépenses", value: amountValue(monthExpenses.totalGross), displayValue: fmtMoney(monthExpenses.totalGross, monthExpenses.currency), color: "red" as const },
    ];
    kpis.push({ label: "Dépenses comptabilisées ce mois", value: fmtMoney(monthExpenses.totalGross, monthExpenses.currency), hint: `Du ${monthStart} au ${monthEnd}`, href: `/finance/operations?kind=expense&status=recorded&from=${monthStart}&to=${monthEnd}`, chartLabel: "Comparaison mensuelle", chart });
  }

  const todo = [
    pending ? { href: "/companies", label: `${pending} entreprise${pending > 1 ? "s" : ""} à valider`, icon: Building2 } : null,
    review ? { href: "/products?status=review", label: `${review} produit${review > 1 ? "s" : ""} à valider avant publication`, icon: PackageCheck } : null,
    drafts ? { href: "/products?status=draft", label: `${drafts} brouillon${drafts > 1 ? "s" : ""} à compléter`, icon: FilePenLine } : null,
  ].filter((x): x is NonNullable<typeof x> => x !== null);

  const shortcuts: { href: string; label: string; icon: LucideIcon }[] = [];
  if (can(perms, "catalog:write")) shortcuts.push({ href: "/products/new", label: "Ajouter un produit", icon: PackagePlus });
  if (can(perms, "admin:write")) shortcuts.push({ href: "/staff/new", label: "Inviter un membre", icon: UserCog });
  if (can(perms, "audit:read")) shortcuts.push({ href: "/audit", label: "Consulter le journal d'audit", icon: ScrollText });
  shortcuts.push({ href: "/account", label: "Sécuriser mon compte", icon: ShieldAlert });

  const operations: OperationSection[] = [];
  if (catalog && productStatuses) {
    operations.push({
      title: "Catalogue",
      items: [
        { label: "Brouillons", count: productStatuses.draft, href: "/products?status=draft" },
        { label: "À valider", count: productStatuses.review, href: "/products?status=review" },
        { label: "Publiés", count: productStatuses.active, href: "/products?status=active" },
        { label: "Archivés", count: productStatuses.archived, href: "/products?status=archived" },
      ],
    });
  }
  if (orders && orderStatuses) {
    operations.push({
      title: "Commandes",
      items: (Object.keys(ORDER_STATUS) as OrderStatus[]).map((status) => ({
        label: ORDER_STATUS[status],
        count: orderStatuses[status],
        href: `/orders?status=${status}`,
      })),
    });
  }
  if (sales && companyStatuses) {
    operations.push({
      title: "Entreprises",
      items: [
        { label: "En attente", count: companyStatuses.pending, href: "/companies?status=pending" },
        { label: "Approuvées", count: companyStatuses.approved, href: "/companies?status=approved" },
        { label: "Rejetées", count: companyStatuses.rejected, href: "/companies?status=rejected" },
      ],
    });
  }
  if (sales && customerStatuses) {
    operations.push({
      title: "Clients",
      items: [
        { label: "Actifs", count: customerStatuses.active, href: "/customers?status=active" },
        { label: "Suspendus", count: customerStatuses.suspended, href: "/customers?status=suspended" },
      ],
    });
  }
  if (quotes && quoteSummary) {
    operations.push({
      title: "Devis",
      description: quoteSummary.truncated ? `Statuts des ${quoteSummary.loaded} demandes les plus récentes sur ${quoteSummary.total}.` : undefined,
      items: (Object.keys(QUOTE_STATUS) as QuoteStatus[]).map((status) => ({
        label: QUOTE_STATUS[status],
        count: quoteSummary.counts[status],
        href: `/quotes?status=${status}`,
      })),
    });
  }
  if (finance && entryStatuses) {
    operations.push({
      title: "Écritures comptables",
      items: [
        { label: "Brouillons", count: entryStatuses.draft, href: "/finance/entries?status=draft" },
        { label: "Validées", count: entryStatuses.posted, href: "/finance/entries?status=posted" },
      ],
    });
  }
  const operationCount = operations.reduce((total, section) => total + section.items.length, 0);

  return (
    <div className="space-y-6">
      <PageHeader title={`${greeting()} ${me?.name?.split(" ")[0] ?? ""}`} subtitle="Voici l'état de la plateforme et ce qui demande votre attention." />

      <div data-guide="dashboard-stats" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {pending !== null && <StatCard label="Entreprises à valider" value={pending} href="/companies" icon={<Building2 className="h-5 w-5" />} tone={pending > 0 ? "alert" : "default"} hint={pending > 0 ? "Demandes en attente de décision" : "Aucune demande en attente"} />}
        {customers !== null && <StatCard label="Clients" value={customers} href="/customers" icon={<Users className="h-5 w-5" />} hint="Comptes particuliers et entreprises" />}
        {active !== null && <StatCard label="Produits publiés" value={active} href="/products?status=active" icon={<PackageCheck className="h-5 w-5" />} hint={`${(drafts ?? 0) + (review ?? 0)} en préparation`} />}
        {staff !== null && <StatCard label="Membres du personnel" value={staff} href="/staff" icon={<UserCog className="h-5 w-5" />} hint="Comptes avec accès au backoffice" />}
      </div>

      {kpis.length > 0 && (
        <section data-guide="dashboard-kpis" aria-labelledby="dashboard-kpis-title">
          <div className="mb-3">
            <h2 id="dashboard-kpis-title" className="text-lg font-semibold text-night">Indicateurs de pilotage</h2>
            <p className="mt-1 text-sm text-slate">{kpis.length} indicateurs calculés à partir des données réelles et limités à vos permissions. Chaque carte inclut un graphique de répartition par statut ou une comparaison mensuelle; aucune tendance historique n’est extrapolée.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {kpis.map((kpi) => (
              <StatCard key={kpi.label} label={kpi.label} value={kpi.value} hint={kpi.hint} href={kpi.href} tone={kpi.alert ? "alert" : "default"} chart={kpi.chart} chartLabel={kpi.chartLabel} />
            ))}
          </div>
        </section>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.8fr)]">
        <Card guide="dashboard-todo" title="À traiter" description="Les actions qui attendent une décision.">
          {todo.length === 0 ? (
            <p className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-6 text-center text-sm text-emerald-800">Tout est à jour. Rien n&apos;attend de décision pour le moment.</p>
          ) : (
            <ul className="space-y-1">
              {todo.map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <Link href={href} className="group flex min-h-14 items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors hover:bg-slate-50">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-amber-50 text-amber-700"><Icon className="h-[18px] w-[18px]" aria-hidden /></span>
                    <span className="flex-1 font-medium text-night group-hover:text-link">{label}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate transition-colors group-hover:text-link" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card guide="dashboard-shortcuts" title="Raccourcis">
          <ul className="space-y-1">
            {shortcuts.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} className="flex min-h-10 items-center gap-3 rounded-md px-2.5 py-2 text-sm text-night transition-colors hover:bg-slate-50 hover:text-link">
                  <Icon className="h-[18px] w-[18px] shrink-0 text-slate" aria-hidden />{label}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {operations.length > 0 && (
        <section data-guide="dashboard-operations" aria-labelledby="dashboard-operations-title">
          <div className="mb-3">
            <h2 id="dashboard-operations-title" className="text-lg font-semibold text-night">Vues opérationnelles</h2>
            <p className="mt-1 text-sm text-slate">{operationCount} accès filtrés, avec des compteurs calculés à partir des données réelles et limités à vos permissions.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {operations.map((section) => (
              <Card key={section.title} title={section.title} description={section.description}>
                <ul className="space-y-1">
                  {section.items.map((item) => (
                    <li key={item.href}>
                      <Link href={item.href} className="flex min-h-10 items-center justify-between gap-3 rounded-md px-2.5 py-2 text-sm text-night transition-colors hover:bg-slate-50 hover:text-link">
                        <span>{item.label}</span>
                        <span className="min-w-9 rounded-md bg-slate-100 px-2 py-1 text-right text-xs font-semibold tabular-nums text-slate-700">{item.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
