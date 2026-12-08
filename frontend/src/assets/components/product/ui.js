// @ts-check
// Classes communes de la fiche produit. Les couleurs viennent des jetons du site (src/index.css, bloc @theme) :
// `night` (bleu nuit) pour le texte fort, les prix et le bouton secondaire ; `action` (jaune) pour le bouton principal
// et les pastilles promo. Aucune couleur nouvelle n'est introduite ici.

/** Bouton principal « Commander maintenant » : fond jaune, texte bleu nuit. */
export const btnPrimary =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-[6px] bg-action px-5 text-[15px] font-bold text-night transition-colors hover:bg-action-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500";
/** Bouton « Ajouter au panier » : fond bleu nuit, texte blanc. */
export const btnDark =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-[6px] bg-night px-5 text-[15px] font-bold text-white transition-colors hover:bg-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500";
/** Lien d'action discret (devis, « Modifier »…). */
export const linkQuiet = "text-[13px] font-medium text-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night";

/** Pastille promo : jaune, texte bleu nuit. */
export const badgePromo = "inline-flex items-center gap-1 rounded-full bg-action px-2.5 py-0.5 text-[12px] font-bold text-night";
/** Pastille de mise en avant : bleu nuit, texte blanc. */
export const badgeDark = "inline-flex items-center gap-1 rounded-full bg-night px-2.5 py-0.5 text-[12px] font-bold text-white";
/** Pastille neutre (catégorie, référence). */
export const badgeSoft = "inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-0.5 text-[12px] font-medium text-gray-700";

/** Encadré d'information : fond gris clair, angles de 8 px. */
export const softBox = "rounded-[8px] bg-gray-100 p-4";
/** Séparateur horizontal de 1 px. */
export const rule = "border-t border-gray-200";
/** Titre de section (accordéons). */
export const sectionHeading = "text-[22px] font-bold text-night";
