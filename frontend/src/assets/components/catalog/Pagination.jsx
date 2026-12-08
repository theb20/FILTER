import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageWindow } from "../../lib/catalogFilters.js";
import { useI18n } from "../../i18n/i18nContext.js";
import { panel } from "./ui.js";

// Pagination des résultats. Une seule page : rien n'est affiché.
export default function Pagination({ page, pages, onPage }) {
  const { t } = useI18n();
  if (pages <= 1) return null;
  const arrow = (dir, Icon, label, target, disabled) => (
    <li>
      <button type="button" onClick={() => onPage(target)} disabled={disabled} aria-label={label}
        className="flex h-9 items-center gap-1 rounded-[3px] border border-gray-300 px-3 text-[13px] font-medium text-night transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:border-gray-200 disabled:text-gray-300 disabled:hover:bg-transparent">
        {dir === "prev" && <Icon size={14} aria-hidden="true" />}
        <span className="hidden sm:inline">{label}</span>
        {dir === "next" && <Icon size={14} aria-hidden="true" />}
      </button>
    </li>
  );

  return (
    <nav className={`${panel} px-4 py-3`} aria-label={t("list.pagination")}>
      <ul className="flex flex-wrap items-center justify-center gap-1.5">
        {arrow("prev", ChevronLeft, t("list.prev"), page - 1, page <= 1)}
        {pageWindow(page, pages).map((n, i) =>
          n === 0 ? (
            <li key={`gap-${i}`} aria-hidden="true" className="px-1 text-gray-400">…</li>
          ) : (
            <li key={n}>
              <button type="button" onClick={() => onPage(n)} aria-current={n === page ? "page" : undefined}
                aria-label={t("list.goToPage", { n })}
                className={`h-9 min-w-9 rounded-[3px] px-2 text-[13px] font-semibold transition ${n === page ? "bg-night text-white" : "border border-gray-300 text-night hover:bg-gray-50"}`}>
                {n}
              </button>
            </li>
          ),
        )}
        {arrow("next", ChevronRight, t("list.next"), page + 1, page >= pages)}
      </ul>
    </nav>
  );
}
