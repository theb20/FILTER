import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/i18nContext.js";

const MAX_CATEGORIES = 6;

export default function CategoryShowcase({ tree = [] }) {
  const { t } = useI18n();
  const visibleCategories = Array.isArray(tree) ? tree.slice(0, MAX_CATEGORIES) : [];

  if (visibleCategories.length === 0) return null;

  return (
    <section aria-labelledby="category-showcase-title" className="py-4 sm:py-8 bg-white ">
      <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <h2 id="category-showcase-title" className="mb-5 text-2xl font-bold tracking-tight text-night sm:mb-6 sm:text-[28px]">
          {t("store.categoryShowcase")}
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-2 lg:grid-cols-6 lg:gap-0">
          {visibleCategories.map((category) => (
            <li key={category.id ?? category.slug} className="min-w-0">
              <Link
                to={`/category?cat=${encodeURIComponent(category.slug)}`}
                className="group relative isolate block h-[240px] overflow-hidden rounded-2xl bg-[#f5f6fa] shadow-[0_8px_24px_rgba(15,26,45,0.07)] transition duration-200 ease-out hover:z-10 hover:-translate-y-1 hover:shadow-pop focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link sm:h-[280px] lg:h-[240px] xl:h-[280px]"
              >
                <span className="relative z-10 block p-4 text-base font-semibold leading-tight text-night sm:p-5 sm:text-lg">
                  {category.name}
                </span>
                {category.imageUrl && (
                  <img
                    src={category.imageUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onError={(event) => { event.currentTarget.style.display = "none"; }}
                    className="absolute inset-x-3 bottom-3 top-14 h-[calc(100%-68px)] w-[calc(100%-24px)] object-contain object-bottom transition-transform duration-300 ease-out group-hover:scale-[1.03] sm:inset-x-4 sm:top-16 sm:h-[calc(100%-76px)] sm:w-[calc(100%-32px)]"
                  />
                )}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
