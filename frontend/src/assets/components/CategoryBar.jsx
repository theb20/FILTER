import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ChevronRight, Menu } from "lucide-react";
import { useI18n } from "../i18n/i18nContext.js";
import { fetchCategories, useAsync } from "../lib/catalog.js";
import GuideButton from "../guide/GuideButton.jsx";

// Troisième étage de l'en-tête : la navigation. À gauche le bouton sombre « Toutes les catégories »
// qui ouvre le méga-menu (catégories à gauche, sous-catégories à droite), puis les liens du site,
// et à droite l'aide guidée. Les catégories viennent du backoffice.
const NAV = [
  ["/", "nav.home"],
  ["/category", "nav.products"],
  ["/brands", "nav.brands"],
  ["/blog", "nav.blog"],
  ["/contact", "nav.contact"],
];

export default function CategoryBar() {
  const { t, lang } = useI18n();
  const { pathname } = useLocation();
  const tree = useAsync(() => fetchCategories().catch(() => []), [lang]).data ?? [];
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef(null);

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const cur = tree[active];

  const navCls = ({ isActive }) =>
    `relative flex min-h-[44px] items-center text-small font-semibold transition-colors ${isActive ? "text-link" : "text-night hover:text-link"} after:absolute after:inset-x-0 after:bottom-1.5 after:h-0.5 after:origin-left after:scale-x-0 after:bg-action after:transition-transform hover:after:scale-x-100 ${isActive ? "after:scale-x-100" : ""}`;

  return (
    <div className="hidden border-b border-mist bg-white lg:block" data-guide="category-bar">
      <div className="mx-auto flex max-w-reading items-stretch gap-6 px-4 md:px-6 lg:px-10 xl:px-16">
        <div ref={box} className="relative py-2">
          <button
            type="button"
            aria-haspopup="true"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className={`flex min-h-[44px] items-center gap-2.5 rounded-full px-5 text-small font-bold uppercase tracking-[0.06em] text-white transition-colors ${open ? "bg-navy" : "bg-night hover:bg-navy"}`}
          >
            <Menu size={17} aria-hidden="true" /> {t("nav.allCategories")}
          </button>

          {open && (
            <div className="absolute left-0 top-full z-[1100] flex w-[860px] max-w-[92vw] overflow-hidden rounded-panel bg-white text-night shadow-2xl ring-1 ring-night/10">
              {tree.length === 0 ? (
                <p className="p-6 text-small text-slate">{t("nav.noCategories")}</p>
              ) : (
                <>
                  <ul className="max-h-[460px] w-[290px] shrink-0 overflow-y-auto border-r border-mist bg-page py-2" role="menu">
                    {tree.map((c, i) => (
                      <li key={c.slug} role="none">
                        <Link
                          role="menuitem"
                          to={`/category?cat=${c.slug}`}
                          onMouseEnter={() => setActive(i)}
                          onFocus={() => setActive(i)}
                          className={`flex min-h-[44px] items-center justify-between gap-2 px-5 text-body ${i === active ? "bg-white font-semibold text-night" : "text-slate hover:bg-white"}`}
                        >
                          <span className="truncate">{c.name}</span>
                          <ChevronRight size={15} className="shrink-0 text-slate/60" aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <div className="min-w-0 flex-1 p-6">
                    <p className="text-h3 font-bold">{cur?.name}</p>
                    <div aria-hidden="true" className="brand-rule mt-2 w-24" />
                    <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1">
                      {(cur?.children ?? []).map((c) => (
                        <li key={c.slug}>
                          <Link to={`/category?cat=${c.slug}`} className="flex min-h-[36px] items-center text-small text-slate hover:text-link hover:underline">{c.name}</Link>
                        </li>
                      ))}
                    </ul>
                    {(cur?.children ?? []).length === 0 && <p className="mt-3 text-small text-slate">{t("nav.noSub")}</p>}
                    <Link to={`/category?cat=${cur?.slug ?? ""}`} className="mt-6 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-night px-5 text-small font-semibold text-white hover:bg-navy">
                      {t("nav.seeAll")} <ChevronRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <nav aria-label={t("nav.menu")} className="flex min-w-0 flex-1 items-center gap-7">
          {NAV.map(([to, key]) => (
            <NavLink key={to} to={to} end={to === "/"} className={navCls}>{t(key)}</NavLink>
          ))}
        </nav>

        <div className="flex items-center">
          <GuideButton round className="border border-mist" />
        </div>
      </div>
    </div>
  );
}
