import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { listMaintenanceTeams, saveMaintenanceTeam } from "@/lib/maintenance-data";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";

export async function GET(request) {
  const authorization = await requireApiUser("ADMIN");
  if (authorization.response) return authorization.response;

  try {
    const result = await listMaintenanceTeams(prisma, new URL(request.url).searchParams);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("Could not load maintenance teams", error);
    return NextResponse.json({ error: "Could not load maintenance teams." }, { status: 500 });
  }
}

export async function POST(request) {
  const authorization = await requireApiUser("ADMIN");
  if (authorization.response) return authorization.response;
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid maintenance team details." }, { status: 400 });
  }
  try {
    const result = await saveMaintenanceTeam(prisma, null, body);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("Could not create maintenance team", error);
    return NextResponse.json({ error: "Could not create maintenance team." }, { status: 500 });
  }
}
