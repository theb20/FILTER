import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Heart, X, ZoomIn } from "lucide-react";
import LineArt from "../LineArt.jsx";
import { useCartStore } from "../../store/cartStore.js";
import { useI18n } from "../../i18n/i18nContext.js";

const FilterScene = lazy(() => import("../../animation/FilterScene.jsx"));

/**
 * Galerie de la fiche produit : vignettes verticales de 64 px, image principale collante, agrandissement au survol
 * et visionneuse plein écran au clic. Sans média saisi au backoffice, la vue 3D de démonstration prend la place.
 *
 * @param {{ product: any }} props
 */
export default function ProductGallery({ product }) {
  const { t } = useI18n();
  const photos = product.media ?? [];
  const [view, setView] = useState(0);
  const [zoom, setZoom] = useState(null);
  const [lightbox, setLightbox] = useState(false);
  const frame = useRef(null);
  const thumbs = useRef(null);
  const closeBtn = useRef(null);

  const many = photos.length > 1;
  const current = photos[Math.min(view, Math.max(0, photos.length - 1))];
  const step = useCallback((d) => setView((i) => (i + d + photos.length) % photos.length), [photos.length]);

  // Mise de côté (♡) : réutilise la liste « gardés pour plus tard » du panier.
  const saved = useCartStore((s) => s.saved.some((i) => i.id === product.id));
  const toggleSaved = useCartStore((s) => s.toggleSavedProduct);

  // Visionneuse : fermeture par Échap, navigation par les flèches, focus porté sur le bouton de fermeture.
  useEffect(() => {
    if (!lightbox) return;
    closeBtn.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") setLightbox(false);
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [lightbox, step]);

  const onMove = (e) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box) return;
    setZoom({ x: ((e.clientX - box.left) / box.width) * 100, y: ((e.clientY - box.top) / box.height) * 100 });
  };

  // Flèches haut/bas dans la colonne de vignettes.
  const onThumbKey = (e) => {
    const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (view + d + photos.length) % photos.length;
    setView(next);
    thumbs.current?.querySelectorAll("button")[next]?.focus();
  };

  return (
    <div data-guide="product-gallery" className="self-start lg:sticky lg:top-[166px]">
      <div className="flex gap-3">
        {many && (
          <ul ref={thumbs} onKeyDown={onThumbKey} aria-label={t("pd.gallery.label")}
            className="hidden max-h-[456px] w-16 shrink-0 flex-col gap-2 overflow-y-auto sm:flex">
            {photos.map((m, i) => (
              <li key={m.id ?? i}>
                <button type="button" onMouseEnter={() => setView(i)} onFocus={() => setView(i)} onClick={() => setView(i)}
                  aria-current={view === i} aria-label={t("pd.gallery.photoAlt", { n: i + 1 })}
                  className={`flex h-16 w-16 items-center justify-center overflow-hidden rounded-[6px] bg-gray-100 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night ${view === i ? "border-2 border-night" : "border border-gray-200 hover:border-gray-400"}`}>
                  <img src={m.url} alt="" loading="lazy" className="h-full w-full object-contain p-1" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="relative min-w-0 flex-1">
          <div ref={frame} onMouseMove={current ? onMove : undefined} onMouseLeave={() => setZoom(null)}
            className="relative flex aspect-square items-center justify-center overflow-hidden rounded-[16px] bg-gray-100">
            {current ? (
              <button type="button" onClick={() => setLightbox(true)} aria-label={t("pd.gallery.open")}
                className="h-full w-full cursor-zoom-in focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-night">
                <img src={current.url} alt={current.alt || product.name}
                  style={zoom ? { transform: "scale(2)", transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
                  className="h-full w-full object-contain p-6 transition-transform duration-150" />
              </button>
            ) : (
              <Suspense fallback={<LineArt stroke="#9ca3af" className="h-2/5" />}>
                <FilterScene className="h-full w-full" drag label={product.name} particles={360} />
              </Suspense>
            )}

            {many && (
              <>
                <button type="button" onClick={() => step(-1)} aria-label={t("pd.gallery.prev")}
                  className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white text-night shadow-md transition hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => step(1)} aria-label={t("pd.gallery.next")}
                  className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white text-night shadow-md transition hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                <span className="absolute bottom-3 right-3 rounded-full bg-night/80 px-2.5 py-0.5 text-[11px] font-medium text-white">{view + 1} / {photos.length}</span>
              </>
            )}
            {/* Indice d'agrandissement : sans survol sur écran tactile, il ne sert qu'à partir des grands écrans. */}
            {current && (
              <span className="pointer-events-none absolute bottom-3 left-3 hidden items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] text-gray-600 sm:inline-flex">
                <ZoomIn size={11} aria-hidden="true" /> {t("pd.gallery.zoom")}
              </span>
            )}
          </div>

          <button type="button" onClick={() => toggleSaved(product)} aria-pressed={saved}
            aria-label={saved ? t("pd.unsave") : t("pd.save")} title={saved ? t("pd.unsave") : t("pd.save")}
            className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white text-night shadow-md transition hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night">
            <Heart size={18} aria-hidden="true" className={saved ? "fill-brand-red text-brand-red" : ""} />
          </button>
        </div>
      </div>

      {lightbox && current && (
        <div role="dialog" aria-modal="true" aria-label={t("pd.gallery.label")} className="fixed inset-0 z-[1100] flex flex-col bg-night/95">
          <div className="flex items-center justify-between px-4 py-3 text-white">
            <p className="truncate text-[14px] font-medium">{product.name}</p>
            <button ref={closeBtn} type="button" onClick={() => setLightbox(false)} aria-label={t("pd.gallery.close")}
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              <X size={22} aria-hidden="true" />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center p-4">
            <img src={current.url} alt={current.alt || product.name} className="max-h-full max-w-full object-contain" />
            {many && (
              <>
                <button type="button" onClick={() => step(-1)} aria-label={t("pd.gallery.prev")}
                  className="absolute left-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-night hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                  <ChevronLeft size={20} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => step(1)} aria-label={t("pd.gallery.next")}
                  className="absolute right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-night hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                  <ChevronRight size={20} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
          {many && (
            <ul className="flex justify-center gap-2 overflow-x-auto px-4 pb-5">
              {photos.map((m, i) => (
                <li key={m.id ?? i}>
                  <button type="button" onClick={() => setView(i)} aria-current={view === i} aria-label={t("pd.gallery.photoAlt", { n: i + 1 })}
                    className={`flex h-14 w-14 items-center justify-center overflow-hidden rounded-[6px] bg-white/10 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${view === i ? "border-2 border-action" : "border border-white/30 hover:border-white/60"}`}>
                    <img src={m.url} alt="" loading="lazy" className="h-full w-full object-contain p-1" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
