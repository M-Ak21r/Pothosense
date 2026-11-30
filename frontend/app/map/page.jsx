import { requireUser } from "@/lib/auth";
import MapDashboard from "./map-dashboard";

export const metadata = { title: "GIS monitoring map" };
export const instant = false;

export default async function MapPage() {
  await requireUser();
  return <MapDashboard />;
}
