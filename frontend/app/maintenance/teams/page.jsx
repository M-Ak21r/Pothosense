import { requireRole } from "@/lib/auth";
import TeamsManagement from "./teams-management";

export const metadata = { title: "Maintenance teams" };
export const instant = false;

export default async function MaintenanceTeamsPage() {
  await requireRole("ADMIN");
  return <TeamsManagement />;
}
