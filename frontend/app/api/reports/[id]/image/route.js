import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { isValidUuid } from "@/lib/report-data";
import { getUploadDirectory } from "@/lib/upload-storage";

const IMAGE_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export async function GET(_request, { params }) {
  const authorization = await requireApiUser();
  if (authorization.response) return authorization.response;
  const { id } = await params;
  if (!isValidUuid(id)) return NextResponse.json({ error: "Report not found." }, { status: 404 });

  try {
    const report = await prisma.potholeReport.findUnique({
      where: { id },
      select: {
        photo: {
          select: { filePath: true, uploadedById: true },
        },
      },
    });
    if (
      !report ||
      (authorization.user.role !== "ADMIN" &&
        report.photo.uploadedById !== authorization.user.id)
    ) {
      return NextResponse.json({ error: "Report not found." }, { status: 404 });
    }

    const uploadDirectory = getUploadDirectory();
    const filePath = path.resolve(/*turbopackIgnore: true*/ report.photo.filePath);
    if (!filePath.startsWith(`${uploadDirectory}${path.sep}`)) {
      console.error("Stored report image is outside private upload storage", id);
      return NextResponse.json({ error: "Image is unavailable." }, { status: 500 });
    }
    const contentType = IMAGE_TYPES[path.extname(filePath).toLowerCase()];
    if (!contentType) return NextResponse.json({ error: "Image is unavailable." }, { status: 404 });
    const image = await readFile(filePath);
    return new NextResponse(image, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error?.code === "ENOENT") {
      return NextResponse.json({ error: "Image is unavailable." }, { status: 404 });
    }
    console.error("Could not read private report image", id, error);
    return NextResponse.json({ error: "Could not load report image." }, { status: 500 });
  }
}
