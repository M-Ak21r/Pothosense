import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { editTicket, getTicket } from "@/lib/maintenance-data";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";

export async function GET(_request, { params }) {
  const authorization = await requireApiUser();
  if (authorization.response) return authorization.response;
  const { id } = await params;

  try {
    const ticket = await getTicket(prisma, authorization.user, id);
    if (!ticket) return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
    return NextResponse.json({ ticket });
  } catch (error) {
    console.error("Could not load maintenance ticket", id, error);
    return NextResponse.json({ error: "Could not load maintenance ticket." }, { status: 500 });
  }
}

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
    return NextResponse.json({ error: "Invalid ticket update." }, { status: 400 });
  }
  try {
    const result = await editTicket(prisma, authorization.user, id, body);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("Could not update maintenance ticket", id, error);
    return NextResponse.json({ error: "Could not update maintenance ticket." }, { status: 500 });
  }
}
