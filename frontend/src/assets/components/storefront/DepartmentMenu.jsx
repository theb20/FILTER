import { Link } from "react-router-dom";
import { ChevronRight, Layers, Menu } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";

/**
 * Colonne « Toutes les catégories » de l'accueil (grand écran). Au survol ou au focus d'une catégorie qui a des
 * sous-catégories, un méga-menu s'ouvre à droite. L'arbre vient du backoffice (Taxonomie du catalogue).
 * Sous lg, la colonne est remplacée par le bouton « Toutes les catégories » de la barre de navigation.
 */
// Au-delà, la colonne dépasserait nettement le carrousel : le reste reste accessible par « Voir toutes les catégories ».
const SHOWN = 10;

export default function DepartmentMenu({ tree }) {
  const { t } = useI18n();
  if (tree.length === 0) return null;
  return (
    <nav aria-label={t("store.departments")} className="rounded-card border border-mist bg-white">
      <p className="flex items-center gap-2 rounded-t-card bg-night px-4 py-3 text-small font-semibold text-white">
        <Menu size={16} aria-hidden="true" /> {t("store.departments")}
      </p>
      <ul className="relative py-1">
        {tree.slice(0, SHOWN).map((c) => {
          const children = c.children ?? [];
          return (
            <li key={c.slug} className="group">
              <Link to={`/category?cat=${c.slug}`} className="flex items-center justify-between gap-2 px-4 py-2 text-small text-night transition-colors hover:text-link group-hover:text-link group-focus-within:text-link">
                <span className="flex min-w-0 items-center gap-3">
                  {c.imageUrl
                    ? <img src={c.imageUrl} alt="" loading="lazy" className="h-5 w-5 shrink-0 rounded object-cover" />
                    : <Layers size={16} aria-hidden="true" className="shrink-0 text-slate group-hover:text-link" />}
                  <span className="line-clamp-2 leading-snug">{c.name}</span>
                </span>
                {children.length > 0 && <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-slate transition-transform group-hover:translate-x-0.5" />}
              </Link>
              {children.length > 0 && (
                <div className="absolute left-full top-0 z-30 hidden min-h-full w-[540px] grid-cols-2 content-start gap-x-8 gap-y-5 rounded-card border border-mist bg-white p-6 shadow-pop group-hover:grid group-focus-within:grid">
                  {children.map((s) => (
                    <div key={s.slug}>
                      <Link to={`/category?cat=${s.slug}`} className="text-small font-semibold text-night hover:text-link hover:underline">{s.name}</Link>
                      {(s.children ?? []).length > 0 && (
                        <ul className="mt-2 space-y-1.5">
                          {s.children.map((g) => (
                            <li key={g.slug}><Link to={`/category?cat=${g.slug}`} className="text-small text-slate hover:text-link hover:underline">{g.name}</Link></li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                  <Link to={`/category?cat=${c.slug}`} className="col-span-2 mt-2 text-small font-semibold text-link hover:underline">
                    {t("store.allIn", { name: c.name })} <span aria-hidden="true">→</span>
                  </Link>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {tree.length > SHOWN && (
        <Link to="/category" className="block rounded-b-card border-t border-mist px-4 py-2.5 text-small font-semibold text-link hover:underline">
          {t("store.allCategories")} <span aria-hidden="true">→</span>
        </Link>
      )}
    </nav>
  );
}
