import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { listMapReports } from "@/lib/map-data";
import { prisma } from "@/lib/prisma";

export async function GET(request) {
  const authorization = await requireApiUser();
  if (authorization.response) return authorization.response;

  try {
    const result = await listMapReports(
      prisma,
      authorization.user,
      new URL(request.url).searchParams,
    );
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("Could not load GIS map reports", error);
    return NextResponse.json({ error: "Could not load map reports." }, { status: 500 });
  }
}
