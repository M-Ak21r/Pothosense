import { requireUser } from "@/lib/auth";
import ReportsDashboard from "./reports-dashboard";

export const metadata = { title: "Pothole reports" };
export const instant = false;

export default async function ReportsPage() {
  const user = await requireUser();
  return <ReportsDashboard isAdmin={user.role === "ADMIN"} />;
}
