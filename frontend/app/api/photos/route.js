import { mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";
import { getUploadDirectory } from "@/lib/upload-storage";
import { extractGpsMetadata } from "@/lib/photo-metadata";
import {
  MAX_IMAGE_SIZE_BYTES,
  getSupportedImageFormat,
  parseLimitedMultipartForm,
  RequestBodyTooLargeError,
} from "@/lib/upload-request";

export async function GET() {
  const authorization = await requireApiUser();
  if (authorization.response) return authorization.response;

  const photos = await prisma.photo.findMany({
    where: { uploadedById: authorization.user.id },
    select: {
      id: true,
      uploadedAt: true,
      processingStatus: true,
      processingError: true,
      modelVersion: true,
      reports: {
        select: {
          id: true,
          boundingBox: true,
          confidence: true,
          severity: true,
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { uploadedAt: "desc" },
    take: 50,
  });
  return NextResponse.json({ photos });
}

export async function POST(request) {
  const authorization = await requireApiUser();
  if (authorization.response) return authorization.response;
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let form;
  try {
    form = await parseLimitedMultipartForm(request);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: "Upload request is too large." }, { status: 413 });
    }
    return NextResponse.json({ error: "Upload a valid image file." }, { status: 400 });
  }
  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function" || file.size === 0) {
    return NextResponse.json({ error: "Choose an image file." }, { status: 400 });
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return NextResponse.json({ error: "Image must be 10 MB or smaller." }, { status: 413 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const format = getSupportedImageFormat(bytes);
  if (!format) {
    return NextResponse.json({ error: "Upload a valid JPEG, PNG, or WebP image." }, { status: 415 });
  }

  const directory = getUploadDirectory();
  const gps = await extractGpsMetadata(bytes);
  const photoId = randomUUID();
  const filePath = path.join(/*turbopackIgnore: true*/ directory, `${photoId}${format.extension}`);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(filePath, bytes, { flag: "wx", mode: 0o600 });

  try {
    const photo = await prisma.photo.create({
      data: {
        id: photoId,
        uploadedById: authorization.user.id,
        filePath,
        ...gps,
        processingStatus: "PENDING",
      },
      select: { id: true, uploadedAt: true, processingStatus: true },
    });
    return NextResponse.json({ photo }, { status: 201 });
  } catch (error) {
    await rm(filePath, { force: true });
    throw error;
  }
}
