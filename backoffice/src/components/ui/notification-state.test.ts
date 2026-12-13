import { describe, expect, it } from "vitest";
import {
  addNotification, markNotificationsRead, removeNotification, setNotificationRead, type NotificationItem,
} from "./notification-state";

const item = (id: number, read = false): NotificationItem => ({
  id, kind: "info", category: "system", priority: "normal", message: `Notification ${id}`, createdAt: id, read,
});

describe("notification state", () => {
  it("keeps the newest notification first and bounds history", () => {
    const history = Array.from({ length: 40 }, (_, index) => item(40 - index));
    const next = addNotification(history, item(41));

    expect(next).toHaveLength(40);
    expect(next[0]?.id).toBe(41);
    expect(next.at(-1)?.id).toBe(2);
    expect(history[0]?.id).toBe(40);
  });

  it("marks every notification read without mutating the existing history", () => {
    const history = [item(1), item(2, true)];
    const next = markNotificationsRead(history);

    expect(next.every((notification) => notification.read)).toBe(true);
    expect(next[1]).toBe(history[1]);
    expect(history[0]?.read).toBe(false);
  });

  it("can mark one notification unread or read", () => {
    const history = [item(1, true), item(2)];
    const next = setNotificationRead(history, 1, false);

    expect(next.map((notification) => notification.read)).toEqual([false, false]);
    expect(history[0]?.read).toBe(true);
    expect(setNotificationRead(next, 99, true)).toBe(next);
  });

  it("removes one notification without changing the others", () => {
    const history = [item(1), item(2)];

    expect(removeNotification(history, 1)).toEqual([item(2)]);
    expect(history).toHaveLength(2);
  });

  it("does not add the same real-time event twice", () => {
    const first = { ...item(1), eventId: "event-1" };
    const next = addNotification([first], { ...item(2), eventId: "event-1" });

    expect(next).toEqual([first]);
  });
});
