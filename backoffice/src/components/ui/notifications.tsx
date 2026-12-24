"use client";

import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CheckCheck, CircleAlert, CircleCheck, Info, Trash2, TriangleAlert, X, type LucideIcon } from "lucide-react";
import {
  addNotification, markNotificationsRead, removeNotification, setNotificationRead,
  DEFAULT_NOTIFICATION_PREFERENCES, isNotificationItem, MAX_NOTIFICATION_HISTORY, NOTIFICATION_CATEGORIES, validNotificationPreferences,
  type NotificationCategory, type NotificationItem, type NotificationKind, type NotificationPreferences, type NotificationPriority,
} from "./notification-state";

type NotificationApi = {
  notifications: NotificationItem[];
  preferences: NotificationPreferences;
  preferencesReady: boolean;
  setInAppEnabled: (enabled: boolean) => void;
  setCategoryEnabled: (category: NotificationCategory, enabled: boolean) => void;
  notify: (message: string, kind?: NotificationKind, duration?: number, href?: string, eventId?: string, title?: string, meta?: { category?: NotificationCategory; priority?: NotificationPriority; createdAt?: number }) => void;
  realtimeStatus: "connecting" | "connected" | "disconnected";
  setRealtimeStatus: (status: "connecting" | "connected" | "disconnected") => void;
  markAllRead: () => void;
  markRead: (id: number, read?: boolean) => void;
  remove: (id: number) => void;
  clearAll: () => void;
  dismissToast: (id: number) => void;
};

const NotificationContext = createContext<NotificationApi | null>(null);
const MAX_VISIBLE = 4;
const HISTORY_STORAGE_KEY = "esh.backoffice.notifications.history.v1";
const PREFERENCES_STORAGE_KEY = "esh.backoffice.notifications.preferences.v1";
const timeoutFor = (kind: NotificationKind) => kind === "error" ? 10_000 : kind === "warning" ? 8_000 : 5_000;

const KIND_STYLE: Record<NotificationKind, { Icon: LucideIcon; title: string; className: string }> = {
  success: { Icon: CircleCheck, title: "Succès", className: "border-emerald-200 bg-emerald-50 text-emerald-900" },
  error: { Icon: CircleAlert, title: "Erreur", className: "border-red-200 bg-red-50 text-red-900" },
  warning: { Icon: TriangleAlert, title: "Attention", className: "border-amber-200 bg-amber-50 text-amber-950" },
  info: { Icon: Info, title: "Information", className: "border-blue-200 bg-blue-50 text-blue-950" },
};

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [storageReady, setStorageReady] = useState(false);
  const [visibleIds, setVisibleIds] = useState<number[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<NotificationApi["realtimeStatus"]>("connecting");
  const nextId = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const seenEventIds = useRef(new Set<string>());
  const preferencesRef = useRef(preferences);
  const initiallyOnLogin = useRef(pathname.startsWith("/login"));

  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);

  useEffect(() => {
    let restoredNotifications: NotificationItem[] | undefined;
    let restoredPreferences: NotificationPreferences | undefined;
    try {
      if (!initiallyOnLogin.current) {
        const history = sessionStorage.getItem(HISTORY_STORAGE_KEY);
        if (history) {
          const parsed: unknown = JSON.parse(history);
          if (Array.isArray(parsed)) {
            restoredNotifications = parsed.filter(isNotificationItem).slice(0, MAX_NOTIFICATION_HISTORY);
            nextId.current = Math.max(0, ...restoredNotifications.map((item) => item.id));
            for (const item of restoredNotifications) if (item.eventId) seenEventIds.current.add(item.eventId);
          }
        }
        const storedPreferences = sessionStorage.getItem(PREFERENCES_STORAGE_KEY);
        if (storedPreferences) {
          const parsed: unknown = JSON.parse(storedPreferences);
          if (validNotificationPreferences(parsed)) restoredPreferences = parsed;
        }
      }
    } catch (error) {
      console.warn("Préférences ou historique des notifications indisponibles pour cette session.", error);
    } finally {
      startTransition(() => {
        if (restoredNotifications) setNotifications(restoredNotifications);
        if (restoredPreferences) setPreferences(restoredPreferences);
        setStorageReady(true);
      });
    }
  }, []);

  useEffect(() => {
    if (!pathname.startsWith("/login")) return;
    startTransition(() => {
      setNotifications([]);
      setPreferences(DEFAULT_NOTIFICATION_PREFERENCES);
      setVisibleIds([]);
    });
    seenEventIds.current.clear();
    try {
      sessionStorage.removeItem(HISTORY_STORAGE_KEY);
      sessionStorage.removeItem(PREFERENCES_STORAGE_KEY);
    } catch (error) {
      console.warn("Impossible d’effacer les notifications à la déconnexion.", error);
    }
  }, [pathname]);

  useEffect(() => {
    if (!storageReady || pathname.startsWith("/login")) return;
    try {
      const history = notifications.filter((item) => item.eventId).slice(0, MAX_NOTIFICATION_HISTORY);
      sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
      sessionStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
    } catch (error) {
      console.warn("Impossible de conserver les notifications dans cette session.", error);
    }
  }, [notifications, preferences, pathname, storageReady]);

  const dismissToast = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setVisibleIds((current) => current.filter((visibleId) => visibleId !== id));
  }, []);

  const notify = useCallback((message: string, kind: NotificationKind = "info", duration?: number, href?: string, eventId?: string, title?: string, meta?: { category?: NotificationCategory; priority?: NotificationPriority; createdAt?: number }) => {
    const text = message.trim();
    if (!text) return;
    const category = meta?.category ?? "system";
    const currentPreferences = preferencesRef.current;
    if (eventId && (!currentPreferences.inAppEnabled || !currentPreferences.categories[category])) return;
    if (eventId && seenEventIds.current.has(eventId)) return;
    if (eventId) {
      seenEventIds.current.add(eventId);
      if (seenEventIds.current.size > 200) seenEventIds.current.delete(seenEventIds.current.values().next().value!);
    }
    const id = ++nextId.current;
    const item: NotificationItem = {
      id, kind, message: text, createdAt: meta?.createdAt ?? Date.now(), read: false,
      category,
      priority: meta?.priority ?? (kind === "error" ? "urgent" : kind === "warning" ? "high" : "normal"),
      ...(eventId ? { eventId } : {}), ...(href ? { href } : {}), ...(title ? { title } : {}),
    };
    setNotifications((current) => addNotification(current, item));
    setVisibleIds((current) => [...current, id].slice(-MAX_VISIBLE));
    const timeout = duration ?? timeoutFor(kind);
    if (timeout > 0) timers.current.set(id, setTimeout(() => dismissToast(id), timeout));
  }, [dismissToast]);

  const setInAppEnabled = useCallback((enabled: boolean) => {
    setPreferences((current) => {
      const next = { ...current, inAppEnabled: enabled };
      preferencesRef.current = next;
      return next;
    });
  }, []);

  const setCategoryEnabled = useCallback((category: NotificationCategory, enabled: boolean) => {
    setPreferences((current) => {
      const next = { ...current, categories: { ...current.categories, [category]: enabled } };
      preferencesRef.current = next;
      return next;
    });
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications(markNotificationsRead);
  }, []);

  const markRead = useCallback((id: number, read = true) => {
    setNotifications((current) => setNotificationRead(current, id, read));
  }, []);

  const remove = useCallback((id: number) => {
    setNotifications((current) => removeNotification(current, id));
    dismissToast(id);
  }, [dismissToast]);

  const clearAll = useCallback(() => {
    timers.current.forEach((timer) => clearTimeout(timer));
    timers.current.clear();
    setNotifications([]);
    setVisibleIds([]);
  }, []);

  useEffect(() => () => {
    timers.current.forEach((timer) => clearTimeout(timer));
    timers.current.clear();
  }, []);

  const value = useMemo(() => ({ notifications, preferences, preferencesReady: storageReady, setInAppEnabled, setCategoryEnabled, notify, realtimeStatus, setRealtimeStatus, markAllRead, markRead, remove, clearAll, dismissToast }), [
    notifications, preferences, storageReady, setInAppEnabled, setCategoryEnabled, notify, realtimeStatus, setRealtimeStatus, markAllRead, markRead, remove, clearAll, dismissToast,
  ]);
  const visible = visibleIds.flatMap((id) => {
    const item = notifications.find((notification) => notification.id === id);
    return item ? [item] : [];
  });

  return (
    <NotificationContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[min(26rem,calc(100vw-2rem))] flex-col gap-2" aria-label="Notifications récentes">
        {visible.map((item) => {
          const style = KIND_STYLE[item.kind];
          const Icon = style.Icon;
          return (
            <section
              key={item.id}
              role={item.kind === "error" ? "alert" : "status"}
              aria-label={item.title ?? style.title}
              className={`pointer-events-auto flex items-start gap-3 rounded-lg border p-3 shadow-lg ${style.className}`}
            >
              <Icon size={18} className="mt-0.5 shrink-0" aria-hidden />
              <p className="min-w-0 flex-1 text-sm leading-5">{item.message}</p>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Fermer la notification"
                className="grid h-6 w-6 shrink-0 place-items-center rounded text-current/70 hover:bg-black/5 hover:text-current"
              >
                <X size={15} aria-hidden />
              </button>
            </section>
          );
        })}
      </div>
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error("useNotifications doit être utilisé dans <NotificationProvider>");
  return context;
}

export function useActionNotification(state: { error?: string; ok?: string } | undefined) {
  const { notify } = useNotifications();
  useEffect(() => {
    if (state?.error) notify(state.error, "error");
    else if (state?.ok) notify(state.ok, "success");
  }, [state, notify]);
}

type RealtimeAlert = {
  id: string; title: string; message: string; kind: NotificationKind;
  category?: NotificationCategory; priority?: NotificationPriority; createdAt?: string; href?: string;
};

function isRealtimeAlert(value: unknown): value is RealtimeAlert {
  if (!value || typeof value !== "object") return false;
  const alert = value as Record<string, unknown>;
  return typeof alert.id === "string" && typeof alert.title === "string" &&
    typeof alert.message === "string" && ["success", "error", "warning", "info"].includes(String(alert.kind)) &&
    (alert.category === undefined || NOTIFICATION_CATEGORIES.includes(alert.category as NotificationCategory)) &&
    (alert.priority === undefined || ["urgent", "high", "normal", "low"].includes(String(alert.priority))) &&
    (alert.createdAt === undefined || typeof alert.createdAt === "string") &&
    (alert.href === undefined || typeof alert.href === "string");
}

export function NotificationRealtime() {
  const { notify, setRealtimeStatus, preferencesReady } = useNotifications();

  useEffect(() => {
    if (!preferencesReady) return;
    let disposed = false;
    let retryDelay = 1_000;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let socket: WebSocket | undefined;
    let abort: AbortController | undefined;

    const scheduleReconnect = () => {
      if (disposed || retryTimer) return;
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        void connect();
      }, retryDelay);
      retryDelay = Math.min(retryDelay * 2, 30_000);
    };

    const connect = async () => {
      if (disposed) return;
      setRealtimeStatus("connecting");
      abort = new AbortController();
      try {
        const response = await fetch("/api/admin/notifications/ticket", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          signal: abort.signal,
        });
        if (response.status === 401 || response.status === 403) {
          setRealtimeStatus("disconnected");
          return;
        }
        if (!response.ok) throw new Error("Ticket WebSocket indisponible");
        const body: unknown = await response.json();
        if (!body || typeof body !== "object") throw new Error("Réponse WebSocket invalide");
        const data = body as Record<string, unknown>;
        if (typeof data.ticket !== "string" || !/^[a-f0-9]{64}$/.test(data.ticket) ||
          typeof data.socketUrl !== "string" || !/^wss?:\/\//.test(data.socketUrl)) {
          throw new Error("Réponse WebSocket invalide");
        }
        if (disposed) return;
        socket = new WebSocket(data.socketUrl, ["ff-admin-alerts", `ff-admin-ticket.${data.ticket}`]);
        socket.onopen = () => {
          retryDelay = 1_000;
          setRealtimeStatus("connected");
        };
        socket.onmessage = (event) => {
          if (typeof event.data !== "string") return;
          try {
            const value: unknown = JSON.parse(event.data);
            if (!isRealtimeAlert(value)) return;
            const href = value.href?.startsWith("/") && !value.href.startsWith("//") ? value.href : undefined;
            const createdAt = value.createdAt ? Date.parse(value.createdAt) : Number.NaN;
            notify(value.message, value.kind, undefined, href, value.id, value.title, {
              category: value.category,
              priority: value.priority,
              ...(Number.isFinite(createdAt) ? { createdAt } : {}),
            });
          } catch {
            return;
          }
        };
        socket.onclose = () => {
          if (disposed) return;
          setRealtimeStatus("disconnected");
          scheduleReconnect();
        };
        socket.onerror = () => socket?.close();
      } catch {
        if (disposed) return;
        setRealtimeStatus("disconnected");
        scheduleReconnect();
      }
    };

    void connect();
    return () => {
      disposed = true;
      abort?.abort();
      if (retryTimer) clearTimeout(retryTimer);
      socket?.close();
    };
  }, [notify, setRealtimeStatus, preferencesReady]);

  return null;
}

export function NotificationCenter() {
  const { notifications, realtimeStatus, markAllRead, clearAll } = useNotifications();
  const [open, setOpen] = useState(false);
  const unread = notifications.filter((item) => !item.read).length;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={toggle}
        aria-label={unread ? `Notifications, ${unread} non lue(s)` : "Notifications"}
        aria-expanded={open}
        aria-controls="notification-center"
        className="relative grid h-9 w-9 place-items-center rounded-md text-slate transition-colors hover:bg-slate-100 hover:text-night"
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden />
        {unread > 0 && <span className="absolute right-1 top-1 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-semibold leading-4 text-white">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <section
          id="notification-center"
          aria-label="Centre de notifications"
          className="absolute right-0 top-11 z-50 w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-line bg-white shadow-xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-night">Notifications</h2>
              <p className="text-xs text-slate">{notifications.length} récente(s)</p>
              <p className="mt-1 text-[11px] text-slate" role="status">
                {realtimeStatus === "connected" ? "Alertes temps réel actives" : realtimeStatus === "connecting" ? "Connexion aux alertes…" : "Alertes temps réel indisponibles"}
              </p>
            </div>
            <button type="button" onClick={() => window.confirm("Supprimer toutes les notifications de cette session ?") && clearAll()} disabled={notifications.length === 0} className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs text-slate hover:bg-page hover:text-night disabled:opacity-40">
              <Trash2 size={14} aria-hidden /> Tout effacer
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate">Aucune notification pour le moment.</p>
          ) : (
            <ul className="max-h-[min(65vh,28rem)] divide-y divide-line overflow-y-auto">
              {notifications.map((item) => {
                const style = KIND_STYLE[item.kind];
                const Icon = style.Icon;
                return (
                  <li key={item.id} className={`flex gap-3 px-4 py-3 ${item.read ? "" : "bg-blue-50/60"}`}>
                    <Icon size={17} className="mt-0.5 shrink-0 text-slate" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-night">{item.title ?? style.title}</p>
                      {item.href
                        ? <a href={item.href} onClick={() => setOpen(false)} className="mt-0.5 block break-words text-sm text-blue-700 hover:underline">{item.message}</a>
                        : <p className="mt-0.5 break-words text-sm text-slate">{item.message}</p>}
                      <time className="mt-1 block text-[11px] text-slate/70" dateTime={new Date(item.createdAt).toISOString()}>
                        {new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(item.createdAt)}
                      </time>
                    </div>
                    {!item.read && <CheckCheck size={15} className="mt-0.5 shrink-0 text-blue-700" aria-label="Non lue" />}
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex items-center justify-between border-t border-line px-4 py-2.5">
            <button type="button" onClick={markAllRead} disabled={unread === 0} className="text-xs font-medium text-link hover:underline disabled:text-slate/50">
              Tout marquer comme lu
            </button>
            <Link href="/notifications" onClick={() => setOpen(false)} className="text-xs font-medium text-link hover:underline">
              Ouvrir le centre
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
