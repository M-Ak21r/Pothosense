import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { getReport } from "@/lib/report-data";
import { prisma } from "@/lib/prisma";

export async function GET(_request, { params }) {
  const authorization = await requireApiUser();
  if (authorization.response) return authorization.response;
  const { id } = await params;

  try {
    const report = await getReport(prisma, authorization.user, id);
    if (!report) return NextResponse.json({ error: "Report not found." }, { status: 404 });
    return NextResponse.json({ report });
  } catch (error) {
    console.error("Could not load pothole report", id, error);
    return NextResponse.json({ error: "Could not load report." }, { status: 500 });
  }
}
