// @ts-check
// Adresses enregistrées pour les prochaines commandes. Le contrat n'expose aucune route d'adresses
// (`/me/addresses` n'existe pas) : elles restent donc DANS LE NAVIGATEUR, comme le panier, et l'interface
// le dit à la personne. Rien n'est envoyé au serveur en dehors de la commande elle-même.
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { upsertAddress } from "../lib/checkout.js";

/**
 * @typedef {import("../lib/checkout.js").AddressForm} AddressForm
 * @typedef {{ list: AddressForm[], save: (address: AddressForm) => void, remove: (index: number) => void }} AddressState
 */

export const ADDRESS_STORAGE_KEY = "ff_addresses_v1";

export const useAddressStore = create(
  persist(
    /** @returns {AddressState} */
    (set) => ({
      list: [],
      save: (address) => set((s) => ({ list: upsertAddress(s.list, address) })),
      remove: (index) => set((s) => ({ list: s.list.filter((_, i) => i !== index) })),
    }),
    { name: ADDRESS_STORAGE_KEY, version: 1, partialize: (s) => ({ list: s.list }) },
  ),
);
