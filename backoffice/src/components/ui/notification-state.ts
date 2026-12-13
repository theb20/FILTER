export type NotificationKind = "success" | "error" | "warning" | "info";
export const NOTIFICATION_CATEGORIES = ["orders", "products", "customers", "deliveries", "finance", "system"] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export type NotificationPriority = "urgent" | "high" | "normal" | "low";
export type NotificationPreferences = {
  inAppEnabled: boolean;
  categories: Record<NotificationCategory, boolean>;
};
export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  inAppEnabled: true,
  categories: { orders: true, products: true, customers: true, deliveries: true, finance: true, system: true },
};
export type NotificationItem = {
  id: number; kind: NotificationKind; category: NotificationCategory; priority: NotificationPriority;
  message: string; createdAt: number; read: boolean; eventId?: string; href?: string; title?: string;
};

export const MAX_NOTIFICATION_HISTORY = 40;

export function addNotification(items: NotificationItem[], item: NotificationItem): NotificationItem[] {
  if (item.eventId && items.some((existing) => existing.eventId === item.eventId)) return items;
  return [item, ...items].slice(0, MAX_NOTIFICATION_HISTORY);
}

export function markNotificationsRead(items: NotificationItem[]): NotificationItem[] {
  return items.map((item) => item.read ? item : { ...item, read: true });
}

export function setNotificationRead(items: NotificationItem[], id: number, read: boolean): NotificationItem[] {
  let changed = false;
  const next = items.map((item) => {
    if (item.id !== id || item.read === read) return item;
    changed = true;
    return { ...item, read };
  });
  return changed ? next : items;
}

export function removeNotification(items: NotificationItem[], id: number): NotificationItem[] {
  return items.filter((item) => item.id !== id);
}

export function isNotificationItem(value: unknown): value is NotificationItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "number" && Number.isSafeInteger(item.id) && item.id > 0 &&
    ["success", "error", "warning", "info"].includes(String(item.kind)) &&
    NOTIFICATION_CATEGORIES.includes(item.category as NotificationCategory) &&
    ["urgent", "high", "normal", "low"].includes(String(item.priority)) &&
    typeof item.message === "string" && typeof item.createdAt === "number" && Number.isFinite(item.createdAt) && typeof item.read === "boolean" &&
    (item.eventId === undefined || typeof item.eventId === "string") &&
    (item.title === undefined || typeof item.title === "string") &&
    (item.href === undefined || typeof item.href === "string" && item.href.startsWith("/") && !item.href.startsWith("//"));
}

export function validNotificationPreferences(value: unknown): value is NotificationPreferences {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  const categories = item.categories;
  if (!categories || typeof categories !== "object") return false;
  const values = categories as Record<string, unknown>;
  return typeof item.inAppEnabled === "boolean" && NOTIFICATION_CATEGORIES.every((category) => typeof values[category] === "boolean");
}
