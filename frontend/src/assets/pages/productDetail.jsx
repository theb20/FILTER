import { useRef, useState } from "react";
import { useParams, useSearchParams, Link, Navigate } from "react-router-dom";
import { ratingStats } from "../lib/productUtils.js";
import { fetchProduct, fetchRelated, useAsync } from "../lib/catalog.js";
import { fetchFaq, fetchProductReviews } from "../lib/content.js";
import { productPath, useSeo, absoluteUrl, textExcerpt } from "../lib/seo.js";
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
  const { t, lang, formatPrice } = useI18n();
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
  // Aperçu de partage (WhatsApp, Facebook, X, e-mail) : photo, prix, début de la description et une invitation à
  // commander. Uniquement ce que la fiche affiche déjà : aucun argument inventé.
  const priceText = product ? (product.onQuote || !(product.price > 0) ? t("price.onQuote") : t("pd.share.price", { price: formatPrice(product.price) })) : "";
  const excerpt = product ? textExcerpt(product.description, 120) : "";
  const shareText = product ? t("pd.share.msg", { name, price: priceText }) : "";
  useSeo(product
    ? {
        title: t("meta.product", { name }),
        shareTitle: `${name} — ${priceText}`,
        description: [excerpt || (product.brand ? t("pd.meta.desc", { name, ref: product.reference, brand: product.brand }) : t("pd.meta.descNoBrand", { name, ref: product.reference })), t("pd.share.cta")].join(" "),
        path: canonical, image: product.media?.[0]?.url ?? product.image, imageAlt: name, type: "product",
        price: product.onQuote || !(product.price > 0) ? null : { amount: product.price, currency: "XOF" },
      }
    : { title: status === "loading" ? t("meta.products") : t("meta.notFound"), noindex: status !== "loading" });

  // Ancienne adresse (ou adresse par identifiant) : redirection vers l'adresse lisible définitive.
  if (product && product.slug && !slug) return <Navigate to={productPath(product)} replace />;

  if (status === "loading") {
    // Hauteur réservée : sans elle, le pied de page s'affiche puis est repoussé par la fiche (décalage mesuré : CLS 0,63).
    return <div className="mx-2.5 mt-2.5 min-h-[120vh] rounded-[6px] bg-white p-10 text-center shadow-card" role="status">{t("data.loading")}</div>;
  }
  if (!product) {
    return (
      <div className="mx-2.5 mt-2.5 rounded-[6px] bg-white p-10 text-center shadow-card">
        <h1 className="text-[32px] font-bold">{t("prod.notFound")}</h1>
        <p className="mt-2">{t("prod.notFound.text")}</p>
        <Link to="/category" className="mt-6 inline-flex rounded-[6px] btn-brand px-5 py-2.5 font-bold ">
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
    <div className="mt-4 w-full bg-white px-4 pb-24 sm:px-6 lg:px-8">
      <JsonLd data={[{
        "@context": "https://schema.org", "@type": "Product",
        name, sku: product.reference, url: absoluteUrl(canonical ?? "/"),
        ...(product.description ? { description: product.description.replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1").slice(0, 5000) } : {}),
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

      {/* 1. Fil d'Ariane, partage, marque, titre, repères et avis */}
      <div className="mt-3">
        <ProductHeader
          product={product}
          stats={stats}
          crumbs={crumbs}
          shareUrl={absoluteUrl(canonical ?? "/")}
          shareText={shareText}
          onReviews={() => setOpenReviews({ at: Date.now() })}
        />
      </div>

      {/* 3. Deux colonnes équilibrées : galerie à gauche, achat à droite */}
      <div className="mt-6 grid items-start gap-8 lg:grid-cols-2">
        <ProductGallery product={product} />
        <section ref={hero} aria-label={t("pd.buy.aria")} className="min-w-0">
          <BuyBox product={product} />
        </section>
      </div>

      {/* 4. Suggestions du catalogue, puis détails complets du produit */}
      {(related.data?.length ?? 0) > 0 && (
        <div className="mt-8">
          <RelatedProducts products={related.data} />
        </div>
      )}

      <ProductSections product={product} reviews={REVIEWS} faq={faq} openReviews={openReviews} />

      <StickyBuyBar product={product} watch={hero} />
    </div>
  );
}
