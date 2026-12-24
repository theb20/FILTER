import { redirect } from "next/navigation";
import NotificationSettings from "@/components/notifications/notification-settings";
import { can } from "@/lib/admin";
import { currentStaff } from "@/lib/staff";

export const metadata = { title: "Préférences d'alertes" };

export default async function NotificationSettingsPage() {
  const { me, needsRefresh } = await currentStaff();
  if (!me) redirect(needsRefresh ? "/session/refresh?next=/notifications/settings" : "/login");
  if (!can(me.permissions, "notifications:read")) redirect("/denied");

  return <NotificationSettings />;
}
