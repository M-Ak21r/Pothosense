import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getReport } from "@/lib/report-data";
import { prisma } from "@/lib/prisma";
import ReportDetails from "./report-details";

export const metadata = { title: "Report details" };
export const instant = false;

export default async function ReportDetailsPage({ params }) {
  const user = await requireUser();
  const { id } = await params;
  const report = await getReport(prisma, user, id);
  if (!report) notFound();
  return <ReportDetails initialReport={report} isAdmin={user.role === "ADMIN"} key={id} reportId={id} />;
}
