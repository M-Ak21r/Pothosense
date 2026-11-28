import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import {
  getMaxUploadFileSizeBytes,
  getUploadDirectory,
  MAX_UPLOAD_FILES,
  PhotoUploadValidationError,
  saveUploadedPhoto,
} from "@/lib/photo-upload";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";

export async function POST(request: Request) {
  const authorization = await requireApiUser();
  if (authorization.response) return authorization.response;
  if (authorization.user.role !== "INSPECTOR" && authorization.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Photo upload access required." }, { status: 403 });
  }
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let maxFileSizeBytes: number;
  try {
    maxFileSizeBytes = getMaxUploadFileSizeBytes();
  } catch {
    console.error("Photo upload configuration is invalid.");
    return NextResponse.json({ error: "Photo uploads are temporarily unavailable." }, { status: 500 });
  }
  const contentLength = request.headers.get("content-length");
  if (
    contentLength &&
    /^\d+$/.test(contentLength) &&
    BigInt(contentLength) >
      BigInt(maxFileSizeBytes) * BigInt(MAX_UPLOAD_FILES) + BigInt(1_048_576)
  ) {
    return NextResponse.json({ error: "The upload request is too large." }, { status: 413 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Provide JPEG or PNG image files." }, { status: 400 });
  }
  const files = formData.getAll("files");
  if (files.length === 0 || files.some((file) => typeof file === "string")) {
    return NextResponse.json({ error: "Provide one or more image files." }, { status: 400 });
  }
  if (files.length > MAX_UPLOAD_FILES) {
    return NextResponse.json(
      { error: `Upload no more than ${MAX_UPLOAD_FILES} images at a time.` },
      { status: 400 },
    );
  }

  const results: Array<
    | {
        success: true;
        photo: {
          id: string;
          uploadedAt: Date;
          processingStatus: string;
          latitude: string | null;
          longitude: string | null;
          gpsAccuracy: string | null;
        };
      }
    | { success: false; error: string }
  > = [];
  let internalFailureCount = 0;
  for (const item of files) {
    const file = item as File;
    try {
      if (file.size > maxFileSizeBytes) {
        throw new PhotoUploadValidationError(
          `Each image must be no larger than ${maxFileSizeBytes} bytes.`,
        );
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const { photo } = await saveUploadedPhoto({
        input: { name: file.name, type: file.type, bytes },
        maxFileSizeBytes,
        uploadDirectory: getUploadDirectory(),
        uploadedById: authorization.user.id,
        createPhoto: (data) =>
          prisma.photo.create({
            data,
            select: {
              id: true,
              uploadedAt: true,
              processingStatus: true,
              latitude: true,
              longitude: true,
              gpsAccuracy: true,
            },
          }),
      });
      results.push({
        success: true,
        photo: {
          ...photo,
          latitude: photo.latitude?.toString() ?? null,
          longitude: photo.longitude?.toString() ?? null,
          gpsAccuracy: photo.gpsAccuracy?.toString() ?? null,
        },
      });
    } catch (error) {
      if (error instanceof PhotoUploadValidationError) {
        results.push({ success: false, error: error.message });
      } else {
        internalFailureCount += 1;
        console.error("Photo upload failed.", error);
        results.push({ success: false, error: "This image could not be uploaded. Please retry." });
      }
    }
  }

  const succeeded = results.filter((result) => result.success).length;
  return NextResponse.json(
    { results },
    {
      status:
        succeeded === results.length
          ? 201
          : succeeded > 0
            ? 207
            : internalFailureCount > 0
              ? 500
              : 400,
    },
  );
}
