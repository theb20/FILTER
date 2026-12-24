"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Bell, CircleDollarSign, Clock3, Package, Search, ShoppingBag, Trash2, Truck, Users, X,
} from "lucide-react";
import { Badge, Card, PageHeader, selectCls, inputCls } from "@/components/ui/ui";
import { useNotifications } from "@/components/ui/notifications";
import { NOTIFICATION_CATEGORIES, type NotificationCategory, type NotificationItem } from "@/components/ui/notification-state";

const CATEGORY_LABEL: Record<NotificationCategory, string> = {
  orders: "Commandes",
  products: "Stocks et produits",
  customers: "Clients",
  deliveries: "Livraisons",
  finance: "Finances",
  system: "Système",
};

const CATEGORY_ICON = {
  orders: ShoppingBag,
  products: Package,
  customers: Users,
  deliveries: Truck,
  finance: CircleDollarSign,
  system: Bell,
} satisfies Record<NotificationCategory, typeof Bell>;

const PRIORITY_LABEL = { urgent: "Urgente", high: "Importante", normal: "Normale", low: "Faible" } as const;
const PRIORITY_TONE = { urgent: "danger", high: "warn", normal: "info", low: "off" } as const;
const formatDate = (timestamp: number) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(timestamp);

type Period = "all" | "day" | "week" | "month";

function isInPeriod(item: NotificationItem, period: Period, now: number) {
  const age = now - item.createdAt;
  if (period === "day") return age <= 24 * 60 * 60 * 1000;
  if (period === "week") return age <= 7 * 24 * 60 * 60 * 1000;
  if (period === "month") return age <= 30 * 24 * 60 * 60 * 1000;
  return true;
}

export default function NotificationDashboard() {
  const { notifications, realtimeStatus, markAllRead, markRead, remove, clearAll } = useNotifications();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | NotificationCategory>("all");
  const [status, setStatus] = useState<"all" | "unread" | "read">("all");
  const [period, setPeriod] = useState<Period>("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [now] = useState(() => Date.now());

  const events = notifications.filter((item) => item.eventId);
  const unread = events.filter((item) => !item.read).length;
  const important = events.filter((item) => item.priority === "urgent" || item.priority === "high").length;
  const needle = query.trim().toLocaleLowerCase("fr");
  const visible = events.filter((item) =>
      (category === "all" || item.category === category) &&
      (status === "all" || (status === "unread" ? !item.read : item.read)) &&
      isInPeriod(item, period, now) &&
      (!needle || `${item.title ?? ""} ${item.message}`.toLocaleLowerCase("fr").includes(needle)),
    );
  const selected = events.find((item) => item.id === selectedId) ?? null;

  const deleteAll = () => {
    if (events.length && window.confirm(`Supprimer les ${events.length} notifications de cette session ?`)) clearAll();
  };

  return (
    <div>
      <PageHeader
        title="Centre de notifications"
        subtitle="Alertes en temps réel du back-office. Le flux peut contenir les commandes, paiements et activités autorisées par votre rôle."
        action={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={markAllRead} disabled={!unread} className="rounded-md border border-line bg-white px-3 py-2 text-sm font-medium text-night hover:bg-page disabled:opacity-50">
              Tout marquer comme lu
            </button>
            <button type="button" onClick={deleteAll} disabled={!events.length} className="inline-flex items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-sm font-medium text-slate hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50">
              <Trash2 size={16} aria-hidden /> Tout supprimer
            </button>
          </div>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-sm font-medium text-slate">Total reçu</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-night">{events.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm font-medium text-slate">Non lues</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-blue-700">{unread}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm font-medium text-slate">Prioritaires</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-amber-700">{important}</p>
        </Card>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-white px-4 py-3 shadow-card">
        <div className="flex items-center gap-2 text-sm text-slate">
          <span className={`h-2 w-2 rounded-full ${realtimeStatus === "connected" ? "bg-emerald-500" : realtimeStatus === "connecting" ? "bg-amber-500" : "bg-red-500"}`} aria-hidden />
          {realtimeStatus === "connected" ? "Flux temps réel actif" : realtimeStatus === "connecting" ? "Connexion au flux…" : "Flux temps réel indisponible"}
        </div>
        <Link href="/notifications/settings" className="text-sm font-medium text-link hover:underline">Préférences de réception</Link>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-3 shadow-card" role="search">
        <label className="relative block w-full sm:w-64">
          <span className="sr-only">Rechercher dans les notifications</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate/60" aria-hidden />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher…" className={`${inputCls} mt-0 pl-9`} />
        </label>
        <select aria-label="Catégorie" value={category} onChange={(event) => setCategory(event.target.value as "all" | NotificationCategory)} className={selectCls}>
          <option value="all">Toutes les catégories</option>
          {NOTIFICATION_CATEGORIES.map((item) => <option key={item} value={item}>{CATEGORY_LABEL[item]}</option>)}
        </select>
        <select aria-label="Statut" value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className={selectCls}>
          <option value="all">Tous les statuts</option><option value="unread">Non lues</option><option value="read">Lues</option>
        </select>
        <select aria-label="Période" value={period} onChange={(event) => setPeriod(event.target.value as Period)} className={selectCls}>
          <option value="all">Toute la session</option><option value="day">Dernières 24 heures</option><option value="week">7 derniers jours</option><option value="month">30 derniers jours</option>
        </select>
        {(query || category !== "all" || status !== "all" || period !== "all") && (
          <button type="button" onClick={() => { setQuery(""); setCategory("all"); setStatus("all"); setPeriod("all"); }} className="px-2 text-sm text-link hover:underline">
            Réinitialiser
          </button>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="overflow-hidden p-0">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <h2 className="font-semibold text-night">Historique de la session</h2>
              <p className="mt-0.5 text-xs text-slate">{visible.length} résultat(s) · conservation en mémoire du navigateur</p>
            </div>
            <Clock3 size={18} className="text-slate" aria-hidden />
          </div>
          {visible.length === 0 ? (
            <div className="px-5 py-14 text-center">
              <Bell className="mx-auto h-8 w-8 text-slate/50" aria-hidden />
              <p className="mt-3 font-medium text-night">{events.length ? "Aucun résultat pour ces filtres." : "Aucune alerte reçue dans cette session."}</p>
              <p className="mt-1 text-sm text-slate">Les événements arrivent ici lorsque le flux temps réel est actif et autorisé.</p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {visible.map((item) => {
                const Icon = CATEGORY_ICON[item.category];
                return (
                  <li key={item.id} className={`flex gap-3 px-5 py-4 ${item.read ? "bg-white" : "bg-blue-50/50"}`}>
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-white text-slate">
                      <Icon size={17} aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-night">{item.title ?? "Notification"}</p>
                        <Badge tone={PRIORITY_TONE[item.priority]}>{PRIORITY_LABEL[item.priority]}</Badge>
                        <Badge tone={item.read ? "off" : "info"}>{item.read ? "Lue" : "Non lue"}</Badge>
                      </div>
                      <p className="mt-1 break-words text-sm text-slate">{item.message}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate">
                        <span>{CATEGORY_LABEL[item.category]}</span>
                        <time dateTime={new Date(item.createdAt).toISOString()}>{formatDate(item.createdAt)}</time>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <button type="button" onClick={() => setSelectedId(item.id)} className="text-xs font-medium text-link hover:underline">Consulter</button>
                      <button type="button" onClick={() => markRead(item.id, !item.read)} className="text-xs text-slate hover:text-night">{item.read ? "Marquer non lue" : "Marquer lue"}</button>
                      <button type="button" onClick={() => remove(item.id)} aria-label="Supprimer la notification" className="rounded p-1 text-slate hover:bg-red-50 hover:text-red-700"><Trash2 size={15} aria-hidden /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card title="Catégories" description="Alertes actuellement émises par le système.">
          <ul className="space-y-3">
            {NOTIFICATION_CATEGORIES.map((item) => {
              const count = events.filter((notification) => notification.category === item).length;
              return (
                <li key={item} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-slate">{CATEGORY_LABEL[item]}</span>
                  <span className="font-medium tabular-nums text-night">{count}</span>
                </li>
              );
            })}
          </ul>
          <p className="mt-5 border-t border-line pt-4 text-xs leading-5 text-slate">
            Les alertes affichées dépendent des événements publiés et des permissions attribuées à votre compte.
          </p>
        </Card>
      </div>

      {selected && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-night/35 p-4" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setSelectedId(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="notification-detail-title" className="w-full max-w-xl rounded-xl border border-line bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate">{CATEGORY_LABEL[selected.category]}</p>
                <h2 id="notification-detail-title" className="mt-1 text-lg font-semibold text-night">{selected.title ?? "Notification"}</h2>
              </div>
              <button type="button" onClick={() => setSelectedId(null)} aria-label="Fermer le détail" className="rounded-md p-1.5 text-slate hover:bg-page"><X size={18} aria-hidden /></button>
            </div>
            <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate">{selected.message}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Badge tone={PRIORITY_TONE[selected.priority]}>{PRIORITY_LABEL[selected.priority]}</Badge>
              <Badge tone={selected.read ? "off" : "info"}>{selected.read ? "Lue" : "Non lue"}</Badge>
              <time className="text-xs text-slate" dateTime={new Date(selected.createdAt).toISOString()}>{formatDate(selected.createdAt)}</time>
            </div>
            <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-line pt-4">
              <button type="button" onClick={() => markRead(selected.id, !selected.read)} className="rounded-md border border-line px-3 py-2 text-sm font-medium text-night hover:bg-page">
                {selected.read ? "Marquer non lue" : "Marquer comme lue"}
              </button>
              <div className="flex gap-2">
                {selected.href && <Link href={selected.href} onClick={() => setSelectedId(null)} className="rounded-md bg-action px-3 py-2 text-sm font-semibold text-white hover:bg-action-dark">Ouvrir la page liée</Link>}
                <button type="button" onClick={() => setSelectedId(null)} className="rounded-md border border-line px-3 py-2 text-sm font-medium text-night hover:bg-page">Fermer</button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
