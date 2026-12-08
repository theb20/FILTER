import { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
import ReviewsPanel from "./ReviewsPanel.jsx";
import FaqAccordion from "../sections/FaqAccordion.jsx";
import { useI18n } from "../../i18n/i18nContext.js";
import { sectionHeading } from "./ui.js";

const show = (a) => (typeof a.value === "boolean" ? (a.value ? "✓" : "✗") : `${a.value}${a.unit ? ` ${a.unit}` : ""}`);

const Chips = ({ items }) => (
  <ul className="flex flex-wrap gap-2">
    {items.map((x) => <li key={x} className="rounded-[4px] bg-gray-100 px-2.5 py-1 text-[13px] text-gray-800">{x}</li>)}
  </ul>
);

/**
 * Une section dépliable. `<details>` garde le contenu dans le DOM même replié : le référencement le voit.
 * @param {{ id: string, title: string, open?: boolean, children: any }} props
 */
function Section({ id, title, open = false, children }) {
  return (
    <details id={id} open={open} className="group border-b border-gray-200 py-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
        <h2 className={sectionHeading}>{title}</h2>
        <ChevronDown size={20} className="shrink-0 text-gray-500 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="pt-4">{children}</div>
    </details>
  );
}

/**
 * Sections pleine largeur de la fiche : description, caractéristiques, compatibilités, avis, questions fréquentes.
 * Une section sans donnée n'est pas rendue.
 *
 * @param {{ product: any, reviews: any[], faq: {q: string, a: string}[], openReviews: {at: number} | null }} props
 */
export default function ProductSections({ product, reviews, faq, openReviews }) {
  const { t } = useI18n();
  const reviewsRef = useRef(null);

  // Le lien « N avis » de l'en-tête déplie la section et y amène le lecteur.
  useEffect(() => {
    if (!openReviews || !reviewsRef.current) return;
    reviewsRef.current.open = true;
    reviewsRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [openReviews]);

  const specRows = [
    [t("prod.reference"), product.reference],
    ...(product.brand ? [[t("prod.spec.brand"), product.brand]] : []),
    ...(product.categoryName ? [[t("prod.spec.category"), product.categoryName]] : []),
    ...product.attributes.map((a) => [a.label, show(a)]),
  ];
  const hasCompat = product.compat.length > 0 || product.crossRefs.length > 0 || product.sectors.length > 0;

  return (
    <div data-guide="product-details" className="mt-8 border-t border-gray-200">
      {product.description && (
        <Section id="description" title={t("pd.tab.desc")} open>
          <p className="max-w-[70ch] whitespace-pre-line text-[14px] leading-relaxed text-gray-800">{product.description}</p>
        </Section>
      )}

      <Section id="caracteristiques" title={t("pd.tab.specs")} open={!product.description}>
        <table className="w-full max-w-[720px] text-left text-[14px]">
          <caption className="sr-only">{t("pd.tab.specs")}</caption>
          <tbody>
            {specRows.map(([k, v], i) => (
              <tr key={k} className={i % 2 ? "bg-white" : "bg-gray-100"}>
                <th scope="row" className="w-2/5 px-3 py-2 font-medium text-gray-600">{k}</th>
                <td className="px-3 py-2 font-medium text-night">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      {hasCompat && (
        <Section id="compatibilites" title={t("pd.tab.compat")}>
          <div className="space-y-5">
            {product.compat.length > 0 && (
              <div>
                <h3 className="mb-2 text-[14px] font-bold text-night">{t("pd.compat")}</h3>
                <Chips items={product.compat} />
              </div>
            )}
            <div>
              <h3 className="mb-2 text-[14px] font-bold text-night">{t("prod.crossRefs")}</h3>
              {product.crossRefs.length > 0 ? <Chips items={product.crossRefs} /> : <p className="text-[14px] text-gray-600">{t("prod.noCross")}</p>}
            </div>
            {product.sectors.length > 0 && (
              <div>
                <h3 className="mb-2 text-[14px] font-bold text-night">{t("pd.sectors")}</h3>
                <Chips items={product.sectors.map((s) => s.name)} />
              </div>
            )}
          </div>
        </Section>
      )}

      <details ref={reviewsRef} id="avis" className="group border-b border-gray-200 py-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
          <h2 className={sectionHeading}>{t("pd.reviews")}{reviews.length > 0 ? ` (${reviews.length})` : ""}</h2>
          <ChevronDown size={20} className="shrink-0 text-gray-500 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="pt-4"><ReviewsPanel reviews={reviews} bare /></div>
      </details>

      {faq.length > 0 && (
        <Section id="questions" title={t("pd.faq")}>
          <div className="max-w-[70ch]"><FaqAccordion items={faq} /></div>
        </Section>
      )}
    </div>
  );
}
