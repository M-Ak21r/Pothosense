import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { processPhoto } from "@/lib/photo-processing";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";

export async function POST(request, { params }) {
  const authorization = await requireApiUser();
  if (authorization.response) return authorization.response;
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Photo not found." }, { status: 404 });
  }
  const result = await processPhoto({
    photoId: id,
    userId: authorization.user.id,
    prisma,
    uploadDirectory: process.env.UPLOAD_DIRECTORY,
  });
  return NextResponse.json(result.body, { status: result.status });
}
