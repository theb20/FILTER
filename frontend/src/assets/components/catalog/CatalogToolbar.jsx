import { LayoutGrid, List, SlidersHorizontal } from "lucide-react";
import { SORTS } from "../../lib/catalogFilters.js";
import { useI18n } from "../../i18n/i18nContext.js";
import { panel } from "./ui.js";

// Barre d'outils des résultats : nombre d'articles affichés, tri, affichage en grille ou en liste.
// Sur petit écran, elle porte aussi le bouton qui ouvre les filtres.
export default function CatalogToolbar({ from, to, total, sort, onSort, view, onView, onOpenFilters, activeCount }) {
  const { t } = useI18n();
  const toggle = (value, Icon, label) => (
    <button type="button" onClick={() => onView(value)} aria-pressed={view === value} aria-label={label} title={label}
      className={`flex h-8 w-8 items-center justify-center rounded-[3px] transition ${view === value ? "bg-night text-white" : "text-gray-500 hover:bg-gray-100"}`}>
      <Icon size={16} aria-hidden="true" />
    </button>
  );

  return (
    <div className={`${panel} flex flex-wrap items-center justify-between gap-3 px-4 py-2.5`}>
      <div className="flex items-center gap-3">
        <button type="button" onClick={onOpenFilters}
          className="inline-flex items-center gap-2 rounded-[3px] border border-gray-300 px-3 py-1.5 text-[13px] font-semibold text-night hover:bg-gray-50 lg:hidden">
          <SlidersHorizontal size={14} aria-hidden="true" /> {t("list.filters")}
          {activeCount > 0 && <span className="rounded-full bg-action px-1.5 text-[11px] font-bold text-black">{activeCount}</span>}
        </button>
        <p className="text-[13px] text-gray-600" role="status">
          {total > 0 ? t("list.showing", { from: from + 1, to, total }) : t(total === 1 ? "list.count.one" : "list.count.other", { n: total })}
        </p>
      </div>

      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2 text-[13px] text-gray-600">
          <span className="hidden sm:inline">{t("list.sortBy")}</span>
          <select value={sort} onChange={(e) => onSort(e.target.value)} aria-label={t("list.sortBy")}
            className="rounded-[3px] border border-gray-300 bg-white px-2 py-1.5 text-[13px] font-medium text-night outline-none focus:border-night">
            {SORTS.map((s) => <option key={s} value={s}>{t(`list.sort.${s}`)}</option>)}
          </select>
        </label>
        <div className="hidden items-center gap-1 border-l border-gray-200 pl-3 sm:flex">
          {toggle("grid", LayoutGrid, t("list.view.grid"))}
          {toggle("list", List, t("list.view.list"))}
        </div>
      </div>
    </div>
  );
}
