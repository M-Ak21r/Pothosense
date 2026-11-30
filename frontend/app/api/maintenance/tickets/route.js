import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { createTicket, listTickets } from "@/lib/maintenance-data";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";

export async function GET(request) {
  const authorization = await requireApiUser();
  if (authorization.response) return authorization.response;

  try {
    const result = await listTickets(
      prisma,
      authorization.user,
      new URL(request.url).searchParams,
    );
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("Could not load maintenance tickets", error);
    return NextResponse.json({ error: "Could not load maintenance tickets." }, { status: 500 });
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
    return NextResponse.json({ error: "Invalid ticket details." }, { status: 400 });
  }
  try {
    const result = await createTicket(prisma, authorization.user, body);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("Could not create maintenance ticket", error);
    return NextResponse.json({ error: "Could not create maintenance ticket." }, { status: 500 });
  }
}
