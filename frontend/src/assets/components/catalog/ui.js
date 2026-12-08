// Classes communes aux pages boutique (catalogue, fiche produit), reprises du style de la fiche web :
// panneaux blancs sur fond gris, angles de 4 px, jaune d'action pour l'appel à l'action, bleu nuit pour les surfaces sombres.
export const panel = "rounded-[4px] bg-white shadow-card";
export const btnAction =
  "inline-flex items-center justify-center gap-2 rounded-[4px] bg-action px-5 py-3 text-[15px] font-bold text-black transition-colors hover:bg-action-dark disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500";
export const btnOutline =
  "inline-flex items-center justify-center gap-2 rounded-[4px] border border-night px-5 py-3 text-[15px] font-bold text-night transition-colors hover:bg-night hover:text-white";
export const btnQuiet =
  "inline-flex items-center justify-center gap-2 rounded-[4px] border border-gray-300 px-4 py-2 text-[14px] font-medium text-gray-700 transition-colors hover:bg-gray-50";
export const tag = "rounded-[3px] bg-action px-2 py-0.5 text-[12px] font-bold text-black";
export const tagSoft = "rounded-[3px] bg-gray-100 px-2 py-0.5 text-[12px] font-medium text-gray-700";
export const priceBox = "rounded-[6px] bg-[#fff8e1] p-4";
export const sectionTitle = "text-[20px] font-semibold text-night";
