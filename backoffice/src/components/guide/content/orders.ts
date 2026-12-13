import type { GuideStep, GuideTour } from "../types";
import { filters, header, help, table } from "./shared";

const step = (id: string, target: string, title: string, text: string, details: string[], placement: GuideStep["placement"] = "auto"): GuideStep => ({
  id, target, title, text, details, placement,
});

export const ordersTours: GuideTour[] = [
  {
    id: "orders",
    title: "Commandes",
    summary: "Retrouver une commande, comprendre son paiement et suivre son avancement.",
    path: "/orders",
    permission: "orders:read",
    match: (p) => p === "/orders",
    steps: [
      header("La liste rassemble les commandes réellement passées sur le site. Les montants, moyens de paiement et états proviennent du service de commandes.", "Vue des commandes"),
      step("statuses", "order-statuses", "Filtrer par étape", "Ces liens ouvrent directement les commandes qui nécessitent un suivi particulier.", [
        "« Toutes » retire le filtre de statut.",
        "Les statuts décrivent l'avancement de la préparation et de l'expédition ; le paiement a son propre état dans le tableau.",
        "Un changement de statut n'encaisse ni ne rembourse un paiement.",
      ], "bottom"),
      filters("La recherche accepte le numéro de commande ou l'e-mail du client. Elle se combine au statut actif ; « Réinitialiser » efface la recherche et les filtres."),
      { ...table("Lire une ligne", "Ouvrez le numéro ou le lien « Ouvrir » pour consulter les articles, les paiements, l'historique et les actions autorisées."), details: [
        "Le total TTC et le moyen de paiement ne sont pas modifiables depuis cette liste.",
        "Les badges distinguent l'état de la commande de l'état du paiement.",
        "Les résultats vides peuvent simplement signifier qu'aucune commande ne correspond au filtre.",
      ] },
      step("pagination", "pagination", "Parcourir les commandes", "La liste est paginée : utilisez les commandes de navigation pour atteindre les autres résultats.", [
        "Affinez d'abord par statut ou recherche pour réduire les commandes à parcourir.",
        "Le numéro de page et les filtres sont transmis dans l'adresse.",
      ], "top"),
      step("payment-settings", "order-payment-settings", "Moyens de paiement", "Ce bloc n'apparaît qu'avec le droit de lecture des réglages de paiement.", [
        "Activez ou désactivez les moyens proposés au moment de la commande.",
        "Les délais, plafonds et zones de paiement à la livraison s'ajustent ici.",
        "Les coordonnées bancaires et les réglages de Mobile Money se gèrent dans Finance → Paiement des devis.",
      ]),
      help,
    ],
  },
  {
    id: "order-detail",
    title: "Détail d'une commande",
    summary: "Vérifier le paiement, faire avancer la commande et conserver une trace des actions.",
    path: "/orders",
    permission: "orders:read",
    match: (p) => /^\/orders\/[^/]+$/.test(p),
    steps: [
      header("Le numéro, la date et l'e-mail identifient la commande. Les badges séparent l'état logistique, l'état de paiement et le moyen choisi.", "Fiche commande"),
      step("items", "order-items", "Articles et total", "Cette section est la référence pour ce que le client a commandé.", [
        "Vérifiez les quantités, prix unitaires, remises, livraison et taxes avant d'agir.",
        "Le total affiché est celui enregistré pour cette commande ; il ne se recalcule pas depuis le catalogue.",
      ], "top"),
      step("payments", "order-payments", "Paiements", "Consultez chaque tentative, son montant, sa date et son état avant de constater un règlement manuel.", [
        "Un virement ou un paiement à la livraison encore ouvert peut être constaté si vous avez le droit de rapprochement.",
        "Saisissez le montant réellement reçu et la date ; pour un virement, la référence bancaire est facultative.",
        "Le formulaire ne s'affiche pas pour les paiements déjà réglés ou pour les moyens confirmés automatiquement.",
      ], "top"),
      step("transition", "order-transition", "Faire avancer la commande", "Seules les transitions autorisées depuis l'état actuel sont proposées.", [
        "Le motif est demandé lors d'une annulation ; une note complémentaire est facultative.",
        "Une commande prépayée ne peut pas être préparée avant confirmation du paiement.",
        "Ces actions sont protégées par les permissions et par une confirmation.",
      ], "left"),
      step("history", "order-history", "Historique et note interne", "L'historique conserve les changements d'état et de paiement avec leur auteur.", [
        "Une note interne n'est pas visible par le client.",
        "Ajoutez-y le contexte opérationnel utile au prochain membre de l'équipe.",
      ], "top"),
      step("addresses", "order-addresses", "Adresses", "Comparez livraison et facturation avant de préparer ou d'expédier la commande.", [
        "Le message ou la référence transmis par le client est affiché séparément.",
        "Aucune adresse n'est changée par les actions de suivi de cette page.",
      ]),
      step("customer-message", "order-customer-message", "Message du client", "La référence ou la note saisie par le client apporte un contexte utile à la préparation.", [
        "Cette section est absente si le client n'a transmis ni référence ni note.",
        "Ne confondez pas son message avec les notes internes de l'historique.",
      ]),
      help,
    ],
  },
];
