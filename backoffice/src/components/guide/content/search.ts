import type { GuideTour } from "../types";
import { header, help } from "./shared";

export const globalSearchTour: GuideTour = {
  id: "global-search",
  title: "Recherche globale",
  summary: "Rechercher un élément dans les domaines autorisés par votre rôle.",
  path: "/search",
  match: (p) => p === "/search",
  steps: [
    header("La recherche interroge les données réelles des domaines auxquels votre rôle donne accès. Les résultats ne contournent pas les permissions.", "Recherche du back-office"),
    {
      id: "query",
      target: "search-box",
      placement: "bottom",
      title: "Saisir une recherche",
      text: "Entrez au moins deux caractères, puis lancez la recherche. Vous pouvez aussi ouvrir cette page depuis le champ global de l'en-tête.",
      details: [
        "La saisie est limitée à 120 caractères et les accents sont ignorés pour la comparaison.",
        "Essayez un nom, une adresse e-mail, un SKU, un numéro de commande ou une référence.",
        "Les domaines indisponibles pour votre rôle ne sont pas interrogés.",
      ],
    },
    {
      id: "results",
      target: "search-results",
      placement: "top",
      title: "Lire les résultats",
      text: "Les résultats sont regroupés par domaine : catalogue, clients, commandes, devis, contenu, personnel, finance ou sources.",
      details: [
        "La plupart des types sont limités à cinq résultats ; les rôles et certaines recherches agrégées peuvent en afficher davantage.",
        "Chaque lien ouvre directement la fiche concernée et les informations secondaires aident à distinguer les homonymes.",
        "Un résultat absent ne prouve pas que l'élément n'existe pas : vérifiez vos permissions et le type de donnée recherché.",
      ],
    },
    help,
  ],
};
