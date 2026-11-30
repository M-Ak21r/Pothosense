import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { saveMaintenanceTeam } from "@/lib/maintenance-data";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";

export async function PATCH(request, { params }) {
  const authorization = await requireApiUser("ADMIN");
  if (authorization.response) return authorization.response;
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const { id } = await params;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid maintenance team details." }, { status: 400 });
  }
  try {
    const result = await saveMaintenanceTeam(prisma, id, body, true);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("Could not update maintenance team", id, error);
    return NextResponse.json({ error: "Could not update maintenance team." }, { status: 500 });
  }
}
