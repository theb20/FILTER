import { Headphones, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import { useI18n } from "../../i18n/i18nContext.js";

const ITEMS = [
  { key: "ship", Icon: Truck },
  { key: "pay", Icon: ShieldCheck },
  { key: "returns", Icon: RotateCcw },
  { key: "support", Icon: Headphones },
];

/**
 * Bandeau de réassurance : quatre pastilles sur fond neutre (réutilisable : fiche produit, panier…).
 * Le libellé porte la promesse, l'infobulle n'est pas le seul porteur de l'information.
 */
export default function ReassuranceStrip({ className = "" }) {
  const { t } = useI18n();
  return (
    <ul className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-4 ${className}`}>
      {ITEMS.map(({ key, Icon }) => (
        <li
          key={key}
          className="flex min-h-[64px] items-center gap-3 rounded-full bg-muted px-5 py-3"
        >
          <Icon size={22} className="shrink-0 text-link" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-small font-bold text-night">{t(`reassure.${key}.title`)}</p>
            <p className="text-small leading-snug text-slate">{t(`reassure.${key}.text`)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
