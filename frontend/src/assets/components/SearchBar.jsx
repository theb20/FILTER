import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Tag, FolderTree, Loader2 } from "lucide-react";
import { useI18n } from "../i18n/i18nContext.js";
import { fetchBrands, fetchCategories, fetchProducts, flattenCategories } from "../lib/catalog.js";
import { ghostCompletion, highlight, suggest } from "../lib/searchSuggest.js";
import LineArt from "./LineArt.jsx";

/**
 * Barre de recherche réutilisable : champ blanc collé à un bouton au bleu du chevron, avec suggestions instantanées.
 *
 * Les suggestions sont classées par lib/searchSuggest.js à partir du catalogue publié (produits, marques,
 * catégories) renvoyé par le service catalog : référence exacte d'abord, puis début de référence, puis les mots
 * du nom / de la marque / de la catégorie, avec tolérance aux fautes de frappe. Rien n'est inventé ; un produit
 * absent du catalogue n'apparaît pas. Le catalogue n'est chargé qu'à la première interaction avec le champ,
 * et mis en cache par lib/catalog.js (60 s) : les deux barres de l'en-tête partagent le même appel.
 *
 * Props :
 * - id            (obligatoire) id de l'input, relié au label
 * - className     classes du conteneur (largeur, marges…)
 * - placeholder   texte d'aide (défaut : texte traduit)
 * - label         libellé accessible (masqué visuellement)
 * - action        route cible de la recherche (défaut "/category")
 * - param         nom du paramètre d'URL (défaut "q")
 * - defaultValue  valeur initiale
 * - onSearch      callback(term) appelé à la place de la navigation si fourni
 * - suggestions   false pour une barre sans liste déroulante
 * - prefix        contenu inséré à gauche, dans la pastille blanche (sélecteur de rayon de l'en-tête)
 * - extraParams   paramètres ajoutés à l'URL de recherche (ex. { cat: "filtration" })
 * - buttonTone    "dark" pour le bouton bleu nuit de la bande de marque, dégradé du chevron sinon
 * - flipPlaceholder  anime le placeholder des champs de recherche de l'en-tête
 */
export default function SearchBar({
  id,
  className = "",
  placeholder,
  label,
  action = "/category",
  param = "q",
  defaultValue = "",
  onSearch,
  guide,
  suggestions = true,
  prefix = null,
  extraParams = null,
  buttonTone = "brand",
  flipPlaceholder = false,
}) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [term, setTerm] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1); // -1 : aucune suggestion choisie, Entrée lance la recherche
  const [index, setIndex] = useState(/** @type {null | {products: any[], brands: any[], categories: any[]}} */ (null));
  const [loading, setLoading] = useState(false);
  const box = useRef(null);
  const inputRef = useRef(null);
  const listId = `${useId()}-hints`;
  const text = placeholder ?? t("search.placeholder");

  // Catalogue chargé à la demande (première frappe ou premier focus), puis rechargé si la langue change.
  const loadIndex = () => {
    if (!suggestions || loading || index) return;
    setLoading(true);
    Promise.all([
      fetchProducts().catch(() => []),
      fetchBrands().catch(() => []),
      fetchCategories().catch(() => []),
    ])
      .then(([products, brands, tree]) => setIndex({ products, brands, categories: flattenCategories(tree) }))
      .finally(() => setLoading(false));
  };
  useEffect(() => { setIndex(null); }, [lang]); // libellés traduits : l'index se recharge au prochain focus

  // Le champ reste instantané ; le classement, plus coûteux, est calculé en différé (React le repousse sous la frappe).
  const query = useDeferredValue(term);
  const hints = useMemo(() => (suggestions && index ? suggest(query, index) : []), [suggestions, index, query]);
  const ghost = open && active < 0 ? ghostCompletion(term, hints) : "";
  const showFlipPlaceholder = flipPlaceholder && !term;
  const showList = suggestions && open && term.trim().length >= 2;

  useEffect(() => { setActive(-1); }, [query]);

  // Fermeture au clic en dehors ou sur Échap.
  useEffect(() => {
    if (!showList) return undefined;
    const onDown = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showList]);

  const go = (/** @type {string} */ value) => {
    setOpen(false);
    if (onSearch) { onSearch(value); return; }
    const qs = new URLSearchParams();
    if (value) qs.set(param, value);
    for (const [k, v] of Object.entries(extraParams ?? {})) if (v) qs.set(k, v);
    const query = qs.toString();
    navigate(query ? `${action}?${query}` : action);
  };

  const submit = (e) => {
    e.preventDefault();
    const chosen = active >= 0 ? hints[active] : null;
    if (chosen) {
      setOpen(false);
      inputRef.current?.blur();
      navigate(chosen.to);
      return;
    }
    go(term.trim());
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") { setOpen(false); setActive(-1); return; }
    // Flèche droite en fin de saisie : accepte la complétion grisée. (Tab reste la tabulation : on ne piège pas le clavier.)
    if (e.key === "ArrowRight" && ghost && e.currentTarget.selectionStart === term.length) {
      e.preventDefault();
      setTerm(term + ghost);
      return;
    }
    if (!showList || hints.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1 >= hints.length ? -1 : i + 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i <= -1 ? hints.length - 1 : i - 1)); }
  };

  const KindIcon = { brand: Tag, category: FolderTree };

  return (
    <div ref={box} className={`relative ${className}`}>
      <form role="search" data-guide={guide} onSubmit={submit} className="pl-4 search-bar-form flex w-full items-center gap-1 rounded-full border border-mist bg-white p-1 transition-colors duration-200 ease-out">
        <label htmlFor={id} className="sr-only">
          {label ?? text}
        </label>
        {/* Préfixe intégré au champ, sans ajouter un second contour autour de la barre. */}
        {prefix && (
          <div className="flex shrink-0 items-center">
            {prefix}
          </div>
        )}
        <div className="relative min-w-0 flex-1">
          {showFlipPlaceholder && (
            <span
              aria-hidden="true"
              className="header-search-placeholder-flip pointer-events-none absolute inset-0 truncate px-4 py-2 text-body text-slate/70"
            >
              {text}
            </span>
          )}
          {/* Complétion grisée : affichée derrière la saisie, qui reste parfaitement lisible par-dessus. */}
          {ghost && (
            <p aria-hidden="true" className="pointer-events-none absolute inset-0 truncate px-4 py-2 text-body text-night">
              <span className="invisible">{term}</span>
              <span className="text-gray-400">{ghost}</span>
            </p>
          )}
          <input
            ref={inputRef}
            id={id}
            type="search"
            value={term}
            onChange={(e) => { setTerm(e.target.value); setOpen(true); loadIndex(); }}
            onFocus={() => { setOpen(true); loadIndex(); }}
            onKeyDown={onKeyDown}
            placeholder={flipPlaceholder ? "" : text}
            autoComplete="off"
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 && hints[active] ? `${listId}-${active}` : undefined}
            className="search-bar-input relative w-full rounded-full bg-transparent px-4 py-2 text-body text-night outline-none placeholder:text-slate/70 [&::-webkit-search-cancel-button]:hidden"
          />
        </div>
        <button
          type="submit"
          aria-label={t("search.button")}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-200 ease-out ${
            buttonTone === "dark" ? "bg-night text-white hover:bg-navy" : "brand-gradient text-night hover:brightness-95"
          }`}
        >
          <Search size={18} aria-hidden="true" />
        </button>
      </form>

      {showList && (
        <div className="absolute left-0 right-0 top-full z-[1200] mt-2 overflow-hidden rounded-card bg-white text-night shadow-2xl ring-1 ring-night/10">
          <ul id={listId} role="listbox" aria-label={t("search.suggestions")} className="max-h-[70vh] overflow-y-auto py-1">
            {hints.map((h, i) => {
              const Icon = KindIcon[h.kind];
              return (
                <li key={h.key} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()} // garde le focus : la liste ne se ferme pas avant le clic
                    onClick={() => { setOpen(false); navigate(h.to); }}
                    className={`flex w-full items-center gap-3 px-3 py-2 text-left ${i === active ? "bg-gray-100" : "hover:bg-gray-50"}`}
                  >
                    {h.kind === "product" ? (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] bg-gray-50">
                        {h.image ? <img src={h.image} alt="" loading="lazy" className="h-8 w-8 object-contain" /> : <LineArt stroke="#ececec" className="h-7 w-7" />}
                      </span>
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] bg-gray-50 text-gray-500">
                        <Icon size={18} aria-hidden="true" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">
                        {highlight(h.label, query).map((part, k) => (
                          <span key={k} className={part.hit ? "font-bold text-night" : ""}>{part.text}</span>
                        ))}
                      </span>
                      <span className="block truncate text-[12.5px] text-gray-600">
                        {h.sub || t(`search.kind.${h.kind}`)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="border-t border-gray-100">
            {loading && hints.length === 0 && (
              <p className="flex items-center gap-2 px-3 py-2.5 text-[13.5px] text-gray-600">
                <Loader2 size={15} className="animate-spin" aria-hidden="true" /> {t("loading")}
              </p>
            )}
            {!loading && hints.length === 0 && (
              <p className="px-3 py-2.5 text-[13.5px] text-gray-600">{t("search.noHint")}</p>
            )}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(term.trim())}
              className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[13.5px] font-semibold text-link hover:bg-gray-50 hover:underline"
            >
              <Search size={10} aria-hidden="true" /> {t("search.seeAll", { q: term.trim() })}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
