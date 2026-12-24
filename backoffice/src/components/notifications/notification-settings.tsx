"use client";

import Link from "next/link";
import { Bell, Mail, Smartphone } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/ui";
import { NOTIFICATION_CATEGORIES, type NotificationCategory } from "@/components/ui/notification-state";
import { useNotifications } from "@/components/ui/notifications";

const CATEGORY_LABEL: Record<NotificationCategory, string> = {
  orders: "Commandes",
  products: "Stocks et produits",
  customers: "Clients",
  deliveries: "Livraisons",
  finance: "Finances",
  system: "Système",
};

function Toggle({ checked, onChange, label, disabled = false }: {
  checked: boolean; onChange: (checked: boolean) => void; label: string; disabled?: boolean;
}) {
  return (
    <label className={`flex items-center gap-3 ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 rounded border-line text-blue-700 focus:ring-action"
      />
      <span className="text-sm font-medium text-night">{label}</span>
    </label>
  );
}

export default function NotificationSettings() {
  const { preferences, setInAppEnabled, setCategoryEnabled } = useNotifications();

  return (
    <div>
      <PageHeader
        title="Préférences d'alertes"
        subtitle="Choisissez les alertes administratives à afficher dans ce navigateur. Ces préférences restent limitées à la session de connexion."
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Notifications dans le back-office" description="Les événements désactivés ne s'affichent pas dans le centre ni en notification instantanée.">
          <div className="space-y-5">
            <Toggle checked={preferences.inAppEnabled} onChange={setInAppEnabled} label="Activer les alertes dans le back-office" />
            <div className="space-y-4 border-t border-line pt-4">
              {NOTIFICATION_CATEGORIES.map((category) => (
                <Toggle
                  key={category}
                  checked={preferences.categories[category]}
                  onChange={(enabled) => setCategoryEnabled(category, enabled)}
                  label={CATEGORY_LABEL[category]}
                  disabled={!preferences.inAppEnabled}
                />
              ))}
            </div>
          </div>
        </Card>

        <Card title="Canaux non configurables ici" description="Les fonctions sont signalées explicitement plutôt que simulées.">
          <div className="space-y-5">
            <div className="flex gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-50 text-slate"><Mail size={18} aria-hidden /></span>
              <div>
                <p className="text-sm font-semibold text-night">E-mail administrateur</p>
                <p className="mt-1 text-sm leading-5 text-slate">Les nouvelles commandes sont envoyées aux membres actifs du personnel disposant de la permission « orders:read ». Le service ne permet pas de choisir d&apos;autres destinataires, des plages horaires ni d&apos;envoyer un e-mail de test.</p>
                <Link href="/emails/templates" className="mt-2 inline-block text-sm font-medium text-link hover:underline">Gérer les e-mails transactionnels clients</Link>
              </div>
            </div>
            <div className="flex gap-3 border-t border-line pt-5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-50 text-slate"><Smartphone size={18} aria-hidden /></span>
              <div>
                <p className="text-sm font-semibold text-night">Notifications push</p>
                <p className="mt-1 text-sm leading-5 text-slate">Aucun canal push ni service worker de notification n&apos;est actuellement disponible dans le back-office.</p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <Card className="mt-5" title="Portée et conservation">
        <div className="flex gap-3">
          <Bell size={18} className="mt-0.5 shrink-0 text-blue-700" aria-hidden />
          <p className="text-sm leading-6 text-slate">
            Les alertes proviennent du flux temps réel et sont filtrées selon les permissions du compte. L’historique et ces préférences sont conservés dans le stockage de session du navigateur, sans archive serveur. Pour éviter de confondre les publics, les réglages ci-dessus ne modifient pas les e-mails automatiques envoyés à la clientèle.
          </p>
        </div>
      </Card>
    </div>
  );
}
