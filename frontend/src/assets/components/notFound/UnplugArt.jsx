import { Unplug, Zap } from "lucide-react";

// Illustration de la page 404 : la fiche débranchée du jeu d'icônes Lucide (lucide-react, licence ISC,
// déjà utilisé partout sur le site) posée sur un halo de la couleur d'accent, avec deux éclairs du même jeu.
// Purement décoratif : l'ensemble est masqué aux lecteurs d'écran, le texte dit déjà ce qui se passe.
export default function UnplugArt({ className = "" }) {
  return (
    <div className={`relative mx-auto aspect-square w-full ${className}`} aria-hidden="true">
      {/* Halo : disque plein de la couleur d'accent, en retrait derrière l'icône */}
      <span className="absolute left-1/2 top-1/2 h-[64%] w-[64%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-action/30" />
      <span className="absolute left-1/2 top-1/2 h-[46%] w-[46%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-action/55" />

      <Unplug
        strokeWidth={1.1}
        className="absolute left-1/2 top-1/2 h-[72%] w-[72%] -translate-x-1/2 -translate-y-1/2 text-night"
      />

      <Zap strokeWidth={1.6} className="absolute left-[12%] top-[16%] h-[13%] w-[13%] text-night/70" />
      <Zap strokeWidth={1.6} className="absolute bottom-[14%] right-[13%] h-[10%] w-[10%] text-night/50" />
    </div>
  );
}
