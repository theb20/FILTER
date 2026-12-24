import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/ui/client";
import { Badge, Card, FilterBar, Notice, PageHeader, Pagination, SearchInput, Table, inputCls } from "@/components/ui/ui";
import { adminGet, adminGetOpt, can } from "@/lib/admin";
import { t } from "@/lib/catalog";
import { currentStaff } from "@/lib/staff";
import type { ProductPage, StockPage } from "@/lib/types";
import { dateFr } from "@/lib/types";
import { adjustStock } from "./actions";

type SP = { q?: string; page?: string; outOfStockOnly?: string; lowStockOnly?: string; ok?: string };

const REASONS = [
  ["receipt", "Réception"],
  ["correction", "Correction d’inventaire"],
  ["damage", "Casse ou perte"],
  ["return", "Retour"],
  ["other", "Autre"],
] as const;

export const metadata = { title: "Stock" };

export default async function StockPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const outOfStockOnly = sp.outOfStockOnly === "true";
  const lowStockOnly = sp.lowStockOnly === "true";
  const { me } = await currentStaff();
  if (!me) redirect("/login");

  const canReadCatalog = can(me.permissions, "catalog:read");
  const canWriteStock = can(me.permissions, "inventory:write");
  const [stock, products] = await Promise.all([
    adminGet<StockPage>("/admin/stock", "/stock", {
      query: { q: sp.q, page, pageSize: 20, outOfStockOnly: outOfStockOnly ? "true" : undefined, lowStockOnly: lowStockOnly ? "true" : undefined },
    }),
    canReadCatalog
      ? adminGetOpt<ProductPage>("/admin/products", "/stock", { query: { q: sp.q, pageSize: 100 } })
      : Promise.resolve(null),
  ]);
  const productById = new Map((products?.items ?? []).map((product) => [product.id, product]));
  const keep = {
    ...(sp.q ? { q: sp.q } : {}),
    ...(outOfStockOnly ? { outOfStockOnly: "true" } : {}),
    ...(lowStockOnly ? { lowStockOnly: "true" } : {}),
  };
  const href = (nextPage: number) => `/stock?${new URLSearchParams({ ...keep, page: String(nextPage) })}`;

  return (
    <div>
      <PageHeader
        title="Stock"
        subtitle="Consultez les quantités réellement disponibles et enregistrez chaque entrée, sortie ou correction. Un produit « Sur stock » sans quantité enregistrée est considéré en rupture."
      />

      {sp.ok === "adjusted" && <Notice kind="ok">Mouvement de stock enregistré.</Notice>}

      {canWriteStock && (
        <Card title="Enregistrer un mouvement" description="Une variation positive ajoute au stock; une variation négative le réduit. Les réservations de commandes sont protégées.">
          {products?.items.length || !canReadCatalog ? (
            <ActionForm action={adjustStock} submit="Enregistrer le mouvement" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {products?.items.length ? (
                <label className="block text-sm font-medium text-night">Produit
                  <select name="productId" required defaultValue="" className={inputCls}>
                    <option value="" disabled>Choisir un produit…</option>
                    {products.items.map((product) => (
                      <option key={product.id} value={product.id}>{t(product.name)} · {product.sku}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="block text-sm font-medium text-night">ID du produit
                  <input name="productId" required className={inputCls} placeholder="UUID du produit" />
                </label>
              )}
              <label className="block text-sm font-medium text-night">Variation de quantité
                <input name="delta" type="number" step="1" min="-1000000" max="1000000" required className={inputCls} placeholder="ex. 10 ou -2" />
              </label>
              <label className="block text-sm font-medium text-night">Motif
                <select name="reason" defaultValue="receipt" className={inputCls}>
                  {REASONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium text-night">Référence <span className="font-normal text-slate">(facultatif)</span>
                <input name="reference" maxLength={100} className={inputCls} placeholder="Bon de livraison, inventaire…" />
              </label>
              <label className="block text-sm font-medium text-night sm:col-span-2">Note <span className="font-normal text-slate">(facultatif)</span>
                <input name="note" maxLength={500} className={inputCls} />
              </label>
            </ActionForm>
          ) : (
            <p className="text-sm text-slate">
              {canReadCatalog
                ? "Aucun produit trouvé. Ajustez la recherche ou créez d’abord un produit."
                : "La permission « catalog:read » est nécessaire pour sélectionner un produit à stocker."}
            </p>
          )}
        </Card>
      )}

      <section className="mt-5">
        <FilterBar reset={{ href: "/stock", show: Object.keys(keep).length > 0 }}>
          <SearchInput defaultValue={sp.q} placeholder="SKU ou produit…" className="w-full sm:w-64" />
          <label className="flex items-center gap-2 px-2 text-sm text-slate">
            <input type="checkbox" name="outOfStockOnly" value="true" defaultChecked={outOfStockOnly} />
            En rupture
          </label>
          <label className="flex items-center gap-2 px-2 text-sm text-slate">
            <input type="checkbox" name="lowStockOnly" value="true" defaultChecked={lowStockOnly} />
            Stock faible
          </label>
        </FilterBar>

        <Table
          head={["Produit", "En stock", "Réservé", "Disponible", "Mis à jour"]}
          empty={stock.items.length === 0 ? "Aucun niveau de stock enregistré." : undefined}
          emptyHint="Les produits sans mouvement initial sont considérés comme ayant une quantité disponible nulle. Enregistrez une réception ci-dessus."
        >
          {stock.items.map((item) => {
            const product = productById.get(item.productId);
            return (
              <tr key={item.productId} className="hover:bg-page">
                <td className="px-4 py-3 font-medium text-night">
                  {product ? (
                    <Link href={`/products/${product.id}`} className="hover:underline">{t(product.name)} · {item.sku}</Link>
                  ) : (
                    <span>{item.sku}</span>
                  )}
                  {!product && <span className="ml-2 text-xs text-slate">{item.productId}</span>}
                </td>
                <td className="px-4 py-3 tabular-nums text-slate">{item.onHand}</td>
                <td className="px-4 py-3 tabular-nums text-slate">{item.reserved}</td>
                <td className="px-4 py-3">
                  <Badge tone={item.available > 0 ? "ok" : "danger"}>{item.available}</Badge>
                </td>
                <td className="px-4 py-3 text-slate">{dateFr(item.updatedAt)}</td>
              </tr>
            );
          })}
        </Table>
        <Pagination page={stock.page.page} totalPages={stock.page.totalPages} total={stock.page.total} noun="produits en stock" href={href} />
      </section>
    </div>
  );
}
