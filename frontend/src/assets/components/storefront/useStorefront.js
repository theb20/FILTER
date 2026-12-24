import { useEffect, useMemo, useState } from "react";
import { useI18n } from "../../i18n/i18nContext.js";
import { useAsync } from "../../lib/catalog.js";
import { fetchOffers, fetchRatings } from "../../lib/content.js";
import { indexOffers, ratingsById } from "../../lib/storefront.js";

/** Horloge partagée de la vitrine : avance chaque seconde (comptes à rebours) ou chaque minute (expiration des offres). */
export function useNow(stepMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(t);
  }, [stepMs]);
  return now;
}

/**
 * Offres en cours et notes des produits, saisies au backoffice. Les requêtes sont mises en cache (60 s) :
 * chaque composant peut appeler ce hook sans multiplier les appels réseau.
 */
export function useStorefront() {
  const { lang } = useI18n();
  const now = useNow();
  const offers = useAsync(() => fetchOffers().catch(() => []), [lang]).data ?? [];
  const ratings = useAsync(() => fetchRatings().catch(() => []), [lang]).data ?? [];
  const index = useMemo(() => indexOffers(offers, now), [offers, now]);
  const byRating = useMemo(() => ratingsById(ratings), [ratings]);
  return { ...index, byRating, rating: (id) => byRating.get(id) ?? null };
}
