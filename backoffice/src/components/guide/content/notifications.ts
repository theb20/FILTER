import type { GuideStep, GuideTour } from "../types";
import { header, help, table } from "./shared";

const step = (id: string, target: string, title: string, text: string, details: string[], placement: GuideStep["placement"] = "auto"): GuideStep => ({
  id, target, title, text, details, placement,
});

export const emailsTours: GuideTour[] = [
  {
    id: "email-templates",
    title: "Contenu des e-mails",
    summary: "Modifier un gabarit, le relire et vérifier les marqueurs avant enregistrement.",
    path: "/emails/templates",
    permission: "notifications:read",
    match: (p) => p === "/emails/templates",
    steps: [
      header("Cette page modifie les textes enregistrés que le service de notification utilisera lors des prochains envois.", "Gabarits d'e-mail"),
      step("selector", "email-template-picker", "Choisir un message et une langue", "Les clés sont définies par le moteur de notification : sélectionnez une clé, puis une langue.", [
        "Les clés sont regroupées par domaine (compte, commande, etc.) et accompagnées de leur objet actuel.",
        "La langue et la clé désignent une règle existante ; elles ne sont ni créées ni modifiées ici.",
        "Une clé suivie de « # » correspond à une variante d'événement.",
      ], "bottom"),
      step("editor", "email-editor", "Modifier le contenu", "Le panneau d'édition sépare les champs de l'e-mail et son aperçu.", [
        "L'objet et le pré-en-tête s'affichent dans la boîte de réception ; le titre et les paragraphes composent le message.",
        "Les paragraphes et les lignes du tableau de détails se saisissent un par ligne.",
        "Le bouton peut être omis, pointer vers le site public ou le back-office, et recevoir un chemin commençant par « / ».",
        "La clé et la langue ne changent pas : seul le contenu du gabarit est enregistré.",
      ]),
      step("markers", "email-preview", "Relire et contrôler les marqueurs", "L'aperçu montre le rendu enregistré au chargement, puis le rendu du brouillon après « Relire ».", [
        "Insérez uniquement les marqueurs listés, entre accolades ; un marqueur inconnu peut être effacé à l'envoi.",
        "« Relire » utilise des valeurs d'exemple et n'envoie aucun e-mail.",
        "Enregistrez seulement après avoir vérifié l'objet, le lien et l'aperçu. La modification s'applique aux prochains envois, sans déploiement.",
        "Sans la permission notifications:write, les champs restent consultables mais ne peuvent pas être enregistrés.",
      ], "left"),
      help,
    ],
  },
  {
    id: "email-suppressions",
    title: "Adresses bloquées",
    summary: "Comprendre les blocages de livraison et débloquer une adresse valide.",
    path: "/emails/suppressions",
    permission: "notifications:read",
    match: (p) => p === "/emails/suppressions",
    steps: [
      header("Aucun e-mail n'est envoyé aux adresses de cette liste, y compris les messages de sécurité.", "Liste de suppression"),
      step("reason", "suppression-info", "Pourquoi les adresses sont bloquées", "Le blocage évite de continuer à écrire à une boîte morte ou à une personne qui a signalé un message.", [
        "Les rebonds permanents et les plaintes pour pourriel bloquent l'adresse.",
        "Un incident temporaire, comme une boîte pleine, ne la bloque pas.",
        "Tant que le blocage reste actif, la personne ne reçoit pas de code de vérification et ne peut pas récupérer son compte par e-mail.",
      ], "bottom"),
      { ...table("Diagnostic et date", "Le motif, le détail du fournisseur et la date aident à vérifier si le blocage est toujours justifié."), details: [
        "Ne débloquez que si l'adresse est confirmée valide, par exemple après une correction du fournisseur ou la recréation de la boîte.",
        "Un déblocage injustifié peut relancer les rebonds et nuire à la distribution pour les autres clients.",
        "L'action « Débloquer » est disponible uniquement avec notifications:write et demande confirmation.",
      ] },
      help,
    ],
  },
];
