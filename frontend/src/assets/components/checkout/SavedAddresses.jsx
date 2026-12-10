import { MapPin, Plus, Trash2 } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";
import { addressSignature, addressSummary } from "../../lib/checkout.js";

// Adresses déjà utilisées sur cet appareil (store/addressStore.js) : un clic remplit le formulaire.
// Rien n'est enregistré côté serveur — le texte sous le titre le dit.
export default function SavedAddresses({ list, current, onUse, onRemove, onNew }) {
  const { t } = useI18n();
  if (list.length === 0) return null;

  const currentSignature = addressSignature(current);

  return (
    <section className="rounded-[8px] border border-gray-200 p-3.5" aria-labelledby="saved-addresses">
      <h2 id="saved-addresses" className="text-[13px] font-semibold text-night">{t("checkout.addr.saved")}</h2>
      <p className="mt-0.5 text-[12px] text-gray-500">{t("checkout.addr.saveHint")}</p>

      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {list.map((address, index) => {
          const selected = addressSignature(address) === currentSignature;
          return (
            <li key={`${addressSignature(address)}-${index}`} className="flex items-start gap-2">
              <button
                type="button"
                onClick={() => onUse(address)}
                aria-pressed={selected}
                className={`flex min-w-0 flex-1 items-start gap-2.5 rounded-[8px] border p-2.5 text-left transition-colors ${
                  selected ? "border-night bg-gray-50" : "border-gray-200 hover:bg-gray-50"
                }`}
              >
                <MapPin size={16} className="mt-0.5 shrink-0 text-gray-500" aria-hidden="true" />
                <span className="min-w-0">
                  {address.contactName && <span className="block truncate text-[13px] font-medium text-night">{address.contactName}</span>}
                  <span className="block text-[12.5px] text-gray-600">{addressSummary(address)}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => onRemove(index)}
                aria-label={`${t("cart.removeShort")} — ${addressSummary(address)}`}
                className="mt-1 rounded-[6px] p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>

      <button type="button" onClick={onNew} className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-link hover:underline">
        <Plus size={14} aria-hidden="true" /> {t("checkout.addr.new")}
      </button>
    </section>
  );
}
