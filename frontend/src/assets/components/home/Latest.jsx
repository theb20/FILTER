import HomeSection from "./HomeSection.jsx";
import ProductTile from "./ProductTile.jsx";
import Rail from "./Rail.jsx";
import { useI18n } from "../../i18n/i18nContext.js";
import { fetchLatest, useAsync } from "../../lib/catalog.js";

// « Nouveautés » : derniers produits publiés, en rail défilant. Masqué tant que le catalogue est vide.
export default function Latest() {
  const { t, lang } = useI18n();
  const list = useAsync(() => fetchLatest().catch(() => []), [lang]).data ?? [];
  if (list.length === 0) return null;

  return (
    <HomeSection id="latest" title={t("latest.title")} action={{ to: "/category", label: t("nav.seeAll") }}>
      <Rail label={t("latest.title")}>
        {list.map((p) => (
          <li key={p.id} className="w-[230px] shrink-0 snap-start sm:w-[248px]">
            <ProductTile product={p} />
          </li>
        ))}
      </Rail>
    </HomeSection>
  );
}
