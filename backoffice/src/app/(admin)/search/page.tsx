import Link from "next/link";
import { redirect } from "next/navigation";
import { Search } from "lucide-react";
import { adminGet, can } from "@/lib/admin";
import { currentStaff } from "@/lib/staff";
import { CONTENT_KINDS } from "@/lib/content-kinds";
import { allCategories, t } from "@/lib/catalog";
import { label, type DocPage } from "@/lib/content";
import { customerName, type BrandPage, type CompanyPage, type CustomerPage, type FinAccountPage, type FinEntryPage, type FinOperationPage, type FinThirdPartyPage, type ProductPage, type Role, type SectorPage, type SourcePage, type StaffPage } from "@/lib/types";
import type { OrderListItem, PageInfo } from "@/lib/orders";
import { Card, EmptyState, PageHeader, btnCls, inputCls } from "@/components/ui/ui";

export const metadata = { title: "Recherche globale" };

type SearchResult = { title: string; href: string; detail?: string };
type SearchGroup = { title: string; items: SearchResult[] };
type OrderPage = { items: OrderListItem[]; page: PageInfo };
type ContentResult = { kind: string; page: DocPage };

const text = (value: unknown) => label(value).trim();
const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const result = (title: string, href: string, detail?: string): SearchResult => ({ title, href, detail });

export default async function GlobalSearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const query = (await searchParams).q?.trim().slice(0, 120) ?? "";
  const normalizedQuery = normalize(query);
  const { me } = await currentStaff();
  if (!me) redirect("/login");
  const permissions = me.permissions;

  let groups: SearchGroup[] = [];
  if (normalizedQuery.length >= 2) {
    const catalog = can(permissions, "catalog:read");
    const customers = can(permissions, "customers:read");
    const orders = can(permissions, "orders:read");
    const quotes = can(permissions, "quotes:read");
    const staff = can(permissions, "admin:read");
    const finance = can(permissions, "finance:read");
    const contentKinds = CONTENT_KINDS.filter((kind) => kind.ops.includes("list") && can(permissions, kind.perm.read));

    const [
      products,
      brands,
      sectors,
      categories,
      customersPage,
      companies,
      ordersPage,
      quotesPage,
      staffPage,
      entries,
      operations,
      accounts,
      thirdParties,
      roles,
      sources,
      contentPages,
    ] = await Promise.all([
      catalog ? adminGet<ProductPage>("/admin/products", "/search", { query: { q: query, page: 1, pageSize: 5 } }) : null,
      catalog ? adminGet<BrandPage>("/admin/brands", "/search", { query: { q: query, page: 1, pageSize: 5 } }) : null,
      catalog ? adminGet<SectorPage>("/admin/sectors", "/search", { query: { q: query, page: 1, pageSize: 5 } }) : null,
      catalog ? allCategories("/search") : null,
      customers ? adminGet<CustomerPage>("/admin/customers", "/search", { query: { q: query, page: 1, pageSize: 5 } }) : null,
      customers ? Promise.all(["pending", "approved", "rejected"].map((status) =>
        adminGet<CompanyPage>("/admin/companies", "/search", { query: { q: query, status, page: 1, pageSize: 5 } }),
      )) : null,
      orders ? adminGet<OrderPage>("/admin/orders", "/search", { query: { q: query, page: 1, pageSize: 5 } }) : null,
      quotes ? adminGet<DocPage>("/admin/quote-requests", "/search", { query: { q: query, page: 1, pageSize: 5 } }) : null,
      staff ? adminGet<StaffPage>("/admin/staff-users", "/search", { query: { q: query, page: 1, pageSize: 5 } }) : null,
      finance ? adminGet<FinEntryPage>("/admin/finance/entries", "/search", { query: { q: query, page: 1, pageSize: 5 } }) : null,
      finance ? adminGet<FinOperationPage>("/admin/finance/operations", "/search", { query: { q: query, page: 1, pageSize: 5 } }) : null,
      finance ? adminGet<FinAccountPage>("/admin/finance/accounts", "/search", { query: { q: query, page: 1, pageSize: 5 } }) : null,
      finance ? adminGet<FinThirdPartyPage>("/admin/finance/third-parties", "/search", { query: { q: query, page: 1, pageSize: 5 } }) : null,
      staff ? adminGet<Role[]>("/admin/roles", "/search") : null,
      can(permissions, "engine:read") ? adminGet<SourcePage>("/admin/sources", "/search", { query: { page: 1, pageSize: 100 } }) : null,
      Promise.all(contentKinds.map(async (kind): Promise<ContentResult> => ({
        kind: kind.slug,
        page: await adminGet<DocPage>(`/admin/${kind.slug}`, "/search", { query: { q: query, page: 1, pageSize: 5 } }),
      }))),
    ]);

    const catalogItems: SearchResult[] = [
      ...(products?.items.map((item) => result(text(item.name), `/products/${item.id}`, `SKU ${item.sku}${item.manufacturerRef ? ` · Réf. ${item.manufacturerRef}` : ""}`)) ?? []),
      ...(brands?.items.map((item) => result(item.name, `/brands/${item.id}`, item.slug)) ?? []),
      ...(sectors?.items.map((item) => result(text(item.name), `/sectors/${item.id}`, item.slug)) ?? []),
      ...(categories?.filter((item) => normalize(`${Object.values(item.name).join(" ")} ${item.slug}`).includes(normalizedQuery)).slice(0, 5)
        .map((item) => result(t(item.name), `/categories/${item.id}`, item.slug)) ?? []),
    ];
    const customerItems: SearchResult[] = [
      ...(customersPage?.items.map((item) => result(customerName(item), `/customers/${item.id}`, item.email)) ?? []),
      ...(companies?.flatMap((page) => page.items).map((item) => result(item.legalName, `/companies/${item.id}`, `${item.taxId} · ${item.country}`)) ?? []),
    ];
    const quoteItems = quotesPage?.items.map((item) => result(
      text(item.name) || text(item.company) || text(item.subject) || "Demande de devis",
      `/quotes/${item.id}`,
      [text(item.email), text(item.reference)].filter(Boolean).join(" · "),
    )) ?? [];
    const financeItems: SearchResult[] = [
      ...(entries?.items.map((item) => result(item.number ?? item.label, `/finance/entries/${item.id}`, `${item.accountingDate} · ${item.journalCode}`)) ?? []),
      ...(operations?.items.map((item) => result(item.label, `/finance/operations/${item.id}`, [item.reference, item.thirdPartyName].filter(Boolean).join(" · "))) ?? []),
      ...(accounts?.items.map((item) => result(`${item.code} · ${item.label}`, `/finance/accounts/${item.id}`)) ?? []),
      ...(thirdParties?.items.map((item) => result(item.displayName, `/finance/third-parties/${item.id}`, item.externalRef ?? undefined)) ?? []),
    ];
    const contentItems = contentPages.flatMap(({ kind: slug, page }) => {
      const definition = CONTENT_KINDS.find((item) => item.slug === slug);
      if (!definition) return [];
      return page.items.map((item) => {
        const title = definition.summary.map((field) => text(item[field])).find(Boolean) || text(item.title) || text(item.name) || definition.single;
        return result(title, `/content/${slug}/${item.id}`, definition.title);
      });
    });
    const roleItems = roles?.filter((item) => normalize(`${item.name} ${item.description ?? ""}`).includes(normalizedQuery))
      .map((item) => result(item.name, `/roles/${item.id}`, item.description ?? undefined)) ?? [];
    const sourceItems = sources?.items.filter((item) => normalize(`${item.name} ${item.baseUrl}`).includes(normalizedQuery))
      .map((item) => result(item.name, `/engine/sources/${item.id}`, item.baseUrl)) ?? [];

    groups = [
      { title: "Catalogue", items: catalogItems },
      { title: "Clients et entreprises", items: customerItems },
      { title: "Commandes", items: ordersPage?.items.map((item) => result(item.number, `/orders/${item.id}`, `${item.customerEmail} · ${item.status}`)) ?? [] },
      { title: "Devis", items: quoteItems },
      { title: "Contenu du site", items: contentItems },
      { title: "Personnel", items: staffPage?.items.map((item) => result(item.name, `/staff/${item.id}`, item.email)) ?? [] },
      { title: "Rôles et permissions", items: roleItems },
      { title: "Finance", items: financeItems },
      { title: "Sources de recherche", items: sourceItems },
    ].filter((group) => group.items.length > 0);
  }

  const totalResults = groups.reduce((total, group) => total + group.items.length, 0);

  return (
    <div className="space-y-5">
      <PageHeader title="Recherche globale" subtitle="Recherchez dans les éléments du back-office auxquels votre rôle vous donne accès." />
      <form action="/search" method="get" role="search" data-guide="search-box" className="flex flex-col gap-3 rounded-lg border border-line bg-white p-4 shadow-card sm:flex-row">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Rechercher dans le back-office</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate/60" aria-hidden />
          <input autoFocus name="q" type="search" defaultValue={query} maxLength={120} placeholder="Nom, e-mail, SKU, commande, référence…" className={`${inputCls} mt-0 pl-9`} />
        </label>
        <button type="submit" className={btnCls}>Rechercher</button>
      </form>

      <div data-guide="search-results">
        {query.length < 2 ? (
          <EmptyState title="Saisissez au moins 2 caractères" hint="La recherche interroge le catalogue, les ventes, les devis, le contenu, le personnel et la finance, selon vos permissions." />
        ) : totalResults === 0 ? (
          <EmptyState title={`Aucun résultat pour « ${query} »`} hint="Vérifiez l’orthographe ou essayez un autre terme." />
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate">{totalResults} résultat{totalResults > 1 ? "s" : ""} affiché{totalResults > 1 ? "s" : ""} dans {groups.length} domaine{groups.length > 1 ? "s" : ""} · jusqu&apos;à 5 par type, affinez votre recherche pour réduire la liste.</p>
            <div className="grid gap-4 lg:grid-cols-2">
              {groups.map((group) => (
                <Card key={group.title} title={group.title}>
                  <ul className="divide-y divide-line">
                    {group.items.map((item) => (
                      <li key={`${item.href}-${item.title}`}>
                        <Link href={item.href} className="block rounded-md px-2.5 py-3 transition-colors hover:bg-slate-50">
                          <span className="block text-sm font-medium text-night">{item.title}</span>
                          {item.detail && <span className="mt-0.5 block truncate text-xs text-slate">{item.detail}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
