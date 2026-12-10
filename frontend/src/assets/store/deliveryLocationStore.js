// @ts-check
import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * @typedef {{ city: string, postalCode: string }} DeliveryLocation
 * @typedef {{ location: DeliveryLocation, setLocation: (city: string, postalCode: string) => void }} DeliveryLocationState
 */

export const DELIVERY_LOCATION_STORAGE_KEY = "ff_delivery_location_v1";

export const useDeliveryLocationStore = create(
  persist(
    /** @returns {DeliveryLocationState} */
    (set) => ({
      location: { city: "", postalCode: "" },
      setLocation: (city, postalCode) =>
        set({ location: { city: city.trim(), postalCode: postalCode.trim() } }),
    }),
    {
      name: DELIVERY_LOCATION_STORAGE_KEY,
      partialize: (state) => ({ location: state.location }),
    },
  ),
);
