import { redirect } from "next/navigation";
import NotificationDashboard from "@/components/notifications/notification-dashboard";
import { can } from "@/lib/admin";
import { currentStaff } from "@/lib/staff";

export const metadata = { title: "Centre de notifications" };

export default async function NotificationsPage() {
  const { me, needsRefresh } = await currentStaff();
  if (!me) redirect(needsRefresh ? "/session/refresh?next=/notifications" : "/login");
  if (!can(me.permissions, "notifications:read")) redirect("/denied");

  return <NotificationDashboard />;
}
