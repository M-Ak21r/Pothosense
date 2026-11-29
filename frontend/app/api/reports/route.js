import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { listReports } from "@/lib/report-data";
import { prisma } from "@/lib/prisma";

export async function GET(request) {
  const authorization = await requireApiUser();
  if (authorization.response) return authorization.response;

  try {
    const result = await listReports(
      prisma,
      authorization.user,
      new URL(request.url).searchParams,
    );
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("Could not load pothole reports", error);
    return NextResponse.json({ error: "Could not load reports." }, { status: 500 });
  }
}
