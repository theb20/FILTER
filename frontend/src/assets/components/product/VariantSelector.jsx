import { useI18n } from "../../i18n/i18nContext.js";

/**
 * Déclinaisons d'un produit, sous forme de puces (dimension, conditionnement, série…).
 *
 * Le catalogue ne publie PAS encore de déclinaisons : `product.variants` est absent et le composant ne rend rien.
 * Il est prêt pour le jour où le contrat les expose, sous la forme :
 *   variants: [{ key, label, options: [{ id, label, available, productSlug? }] , selectedId }]
 * Aucune déclinaison n'est déduite des caractéristiques techniques : ce sont les specs de CE produit, pas des choix.
 *
 * @param {{ groups?: {key: string, label: string, selectedId?: string, options: {id: string, label: string, available?: boolean, productSlug?: string}[]}[],
 *           onSelect?: (groupKey: string, optionId: string) => void }} props
 */
export default function VariantSelector({ groups, onSelect }) {
  const { t } = useI18n();
  const usable = (groups ?? []).filter((g) => g.options?.length > 1);
  if (usable.length === 0) return null;

  return (
    <div className="space-y-3">
      {usable.map((g) => {
        const active = g.options.find((o) => o.id === g.selectedId);
        return (
          <fieldset key={g.key}>
            <legend className="mb-1.5 text-[13px] text-gray-700">
              {g.label} : <span className="font-semibold text-night">{active?.label ?? t("pd.variant.choose")}</span>
            </legend>
            <ul className="flex flex-wrap gap-2">
              {g.options.map((o) => {
                const selected = o.id === g.selectedId;
                const off = o.available === false;
                return (
                  <li key={o.id}>
                    <button type="button" disabled={off} aria-pressed={selected} onClick={() => onSelect?.(g.key, o.id)}
                      className={`rounded-[6px] px-3 py-1.5 text-[13px] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night ${
                        off ? "cursor-not-allowed bg-gray-100 text-gray-400 line-through"
                        : selected ? "border-[1.5px] border-night bg-white font-semibold text-night"
                        : "border-[1.5px] border-transparent bg-gray-100 text-gray-800 hover:border-gray-400"}`}>
                      {o.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}
    </div>
  );
}
