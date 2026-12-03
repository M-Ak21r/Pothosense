import { requireUser } from "@/lib/auth";
import TicketsDashboard from "./tickets-dashboard";

export const metadata = { title: "Maintenance tickets" };
export const instant = false;

export default async function MaintenanceTicketsPage() {
  const user = await requireUser();
  return <TicketsDashboard isAdmin={user.role === "ADMIN"} />;
}
