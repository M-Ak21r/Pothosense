import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getTicket } from "@/lib/maintenance-data";
import { prisma } from "@/lib/prisma";
import TicketDetails from "./ticket-details";

export async function generateMetadata({ params }) {
  const { id } = await params;
  return { title: `Ticket ${id}` };
}

export const instant = false;

export default async function MaintenanceTicketPage({ params }) {
  const user = await requireUser();
  const { id } = await params;
  const ticket = await getTicket(prisma, user, id);
  if (!ticket) notFound();
  return <TicketDetails initialTicket={ticket} isAdmin={user.role === "ADMIN"} />;
}
