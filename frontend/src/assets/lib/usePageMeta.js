import { useSeo } from "./seo.js";

// Compatibilité : titre + description d'une page indexable dont l'adresse canonique est le chemin courant SANS
// paramètres. Pour une page avec un chemin canonique précis ou non indexable, utiliser useSeo (seo.js).
export function usePageMeta(title, description, path = typeof window !== "undefined" ? window.location.pathname : "/") {
  useSeo({ title, description, path });
}
