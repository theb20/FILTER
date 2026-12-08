import { useRef, useState } from "react";
import { useParams, useSearchParams, Link, Navigate } from "react-router-dom";
import { ratingStats } from "../lib/productUtils.js";
import { fetchProduct, fetchRelated, useAsync } from "../lib/catalog.js";
import { fetchFaq, fetchProductReviews } from "../lib/content.js";
import { productPath, useSeo, absoluteUrl } from "../lib/seo.js";
import { useI18n } from "../i18n/i18nContext.js";
import JsonLd from "../components/JsonLd.jsx";
import BuyBox from "../components/product/BuyBox.jsx";
import ProductGallery from "../components/product/ProductGallery.jsx";
import ProductHeader from "../components/product/ProductHeader.jsx";
import ProductSections from "../components/product/ProductSections.jsx";
import RelatedProducts from "../components/product/RelatedProducts.jsx";
import StickyBuyBar from "../components/product/StickyBuyBar.jsx";

const SCHEMA_AVAILABILITY = { in_stock: "https://schema.org/InStock", low_stock: "https://schema.org/LimitedAvailability", out_of_stock: "https://schema.org/OutOfStock", made_to_order: "https://schema.org/MadeToOrder" };

// Fiche produit détaillée : galerie, prix et achat, réassurance, détails / avis / FAQ, produits associés.
export default function ProductDetail() {
  const { t, lang } = useI18n();
  const hero = useRef(null); // bloc d'achat du haut : la barre collante apparaît quand il sort de l'écran
  const [openReviews, setOpenReviews] = useState(null); // section « Avis » dépliée depuis l'en-tête de fiche
  // Adresse publique : /produit/<slug>. L'ancienne adresse /card?id=<uuid> reste lue puis redirigée.
  const { slug = "" } = useParams();
  const [params] = useSearchParams();
  const legacyId = params.get("id") ?? "";
  const key = slug || legacyId;
  const { status, data: product } = useAsync(() => (key ? fetchProduct(key) : Promise.reject(Object.assign(new Error("none"), { status: 404 }))), [key, lang]);
  const id = product?.id ?? "";
  const related = useAsync(() => (id ? fetchRelated(id).catch(() => []) : Promise.resolve([])), [id, lang]);
  const reviewsState = useAsync(() => (id ? fetchProductReviews(id).catch(() => ({ items: [], count: 0, average: 0 })) : Promise.resolve({ items: [], count: 0, average: 0 })), [id, lang]);
  const REVIEWS = reviewsState.data?.items ?? [];
  const faqState = useAsync(() => fetchFaq().catch(() => []), [lang]);
  const stats = ratingStats(REVIEWS);
  const name = product?.name ?? "";

  const canonical = product ? productPath(product) : null;
  useSeo(product
    ? { title: t("meta.product", { name }), description: product.brand ? t("pd.meta.desc", { name, ref: product.reference, brand: product.brand }) : t("pd.meta.descNoBrand", { name, ref: product.reference }), path: canonical, image: product.media?.[0]?.url ?? product.image, type: "product" }
    : { title: status === "loading" ? t("meta.products") : t("meta.notFound"), noindex: status !== "loading" });

  // Ancienne adresse (ou adresse par identifiant) : redirection vers l'adresse lisible définitive.
  if (product && product.slug && !slug) return <Navigate to={productPath(product)} replace />;

  if (status === "loading") {
    // Hauteur réservée : sans elle, le pied de page s'affiche puis est repoussé par la fiche (décalage mesuré : CLS 0,63).
    return <div className="mx-2.5 mt-2.5 min-h-[120vh] rounded-[4px] bg-white p-10 text-center shadow-card" role="status">{t("data.loading")}</div>;
  }
  if (!product) {
    return (
      <div className="mx-2.5 mt-2.5 rounded-[4px] bg-white p-10 text-center shadow-card">
        <h1 className="text-[32px] font-bold">{t("prod.notFound")}</h1>
        <p className="mt-2">{t("prod.notFound.text")}</p>
        <Link to="/category" className="mt-6 inline-flex rounded-[3px] bg-action px-5 py-2.5 font-bold hover:bg-action-dark">
          {t("cart.browse")} <span aria-hidden="true">&nbsp;→</span>
        </Link>
      </div>
    );
  }

  const faq = (faqState.data ?? []).map((f) => ({ q: f.question, a: f.answer }));
  const crumbs = [
    [t("nav.home"), "/"],
    [t("nav.products"), "/category"],
    [product.categoryName, `/category?cat=${product.category}`],
  ];

  return (
    <div className="mx-auto mt-4 w-full max-w-[1180px] bg-white px-4 pb-24">
      <JsonLd data={[{
        "@context": "https://schema.org", "@type": "Product",
        name, sku: product.reference, url: absoluteUrl(canonical ?? "/"),
        ...(product.description ? { description: product.description.slice(0, 5000) } : {}),
        ...(product.media?.length ? { image: product.media.map((m) => absoluteUrl(m.url)) } : product.image ? { image: [absoluteUrl(product.image)] } : {}),
        ...(product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {}),
        // Offre seulement pour un prix fixe affiché (jamais pour « sur devis ») : prix hors taxes, en XOF.
        ...(!product.onQuote && product.price > 0 ? { offers: { "@type": "Offer", url: absoluteUrl(canonical ?? "/"), priceCurrency: "XOF", price: product.price,
          // « Disponibilité sur demande » (aucun stock saisi) : pas de disponibilité déclarée, jamais « en rupture ».
          ...(SCHEMA_AVAILABILITY[product.availability] ? { availability: SCHEMA_AVAILABILITY[product.availability] } : {}) } } : {}),
        ...(stats.count > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: stats.average, reviewCount: stats.count } } : {}),
      }, {
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        itemListElement: [...crumbs.map(([label, to], i) => ({ "@type": "ListItem", position: i + 1, name: label, item: absoluteUrl(to) })),
          { "@type": "ListItem", position: crumbs.length + 1, name }],
      }]} />

      {/* 1. Fil d'Ariane */}
      <nav aria-label={t("prod.breadcrumb")} data-guide="product-breadcrumb" className="text-[12.5px]">
        <ol className="flex flex-wrap items-center gap-1.5 text-gray-600">
          {crumbs.filter(([label]) => label).map(([label, to]) => (
            <li key={to} className="flex items-center gap-1.5">
              <Link to={to} className="underline-offset-2 hover:text-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">{label}</Link>
              <span aria-hidden="true" className="text-gray-400">/</span>
            </li>
          ))}
          <li aria-current="page" className="max-w-[46ch] truncate font-medium text-night">{name}</li>
        </ol>
      </nav>

      {/* 2. En-tête pleine largeur */}
      <div className="mt-3">
        <ProductHeader product={product} stats={stats} onReviews={() => setOpenReviews({ at: Date.now() })} />
      </div>

      {/* 3. Deux colonnes : galerie à gauche, achat à droite */}
      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[58fr_42fr]">
        <ProductGallery product={product} />
        <section ref={hero} aria-label={t("pd.buy.aria")} className="min-w-0">
          <BuyBox product={product} />
        </section>
      </div>

      {/* 4. Sections dépliables, pleine largeur */}
      <ProductSections product={product} reviews={REVIEWS} faq={faq} openReviews={openReviews} />

      {/* 5. Produits associés, avant la lettre d'information */}
      <div className="mt-8">
        <RelatedProducts products={related.data ?? []} />
      </div>

      <StickyBuyBar product={product} watch={hero} />
    </div>
  );
}
