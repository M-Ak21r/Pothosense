import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { Readable } from "node:stream";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { getUploadDirectory, resolveUploadDirectory } from "@/lib/photo-upload";
import { prisma } from "@/lib/prisma";
export async function GET(_request, context) {
    const authorization = await requireApiUser();
    if (authorization.response)
        return authorization.response;
    const { id } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
        return NextResponse.json({ error: "Photo not found." }, { status: 404 });
    }
    const photo = await prisma.photo.findUnique({
        where: { id },
        select: { uploadedById: true, filePath: true },
    });
    if (!photo ||
        (authorization.user.role !== "ADMIN" && photo.uploadedById !== authorization.user.id)) {
        return NextResponse.json({ error: "Photo not found." }, { status: 404 });
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png)$/i.test(photo.filePath)) {
        console.error("Photo record contains an invalid managed file path.");
        return NextResponse.json({ error: "Photo image is unavailable." }, { status: 404 });
    }
    const extension = path.extname(photo.filePath).toLowerCase();
    const contentType = extension === ".jpg" || extension === ".jpeg"
        ? "image/jpeg"
        : extension === ".png"
            ? "image/png"
            : null;
    if (!contentType) {
        return NextResponse.json({ error: "Photo image is unavailable." }, { status: 404 });
    }
    try {
        const directory = await realpath(getUploadDirectory());
        resolveUploadDirectory(directory, process.cwd());
        const absolutePath = path.resolve(directory, photo.filePath);
        if (!absolutePath.startsWith(`${directory}${path.sep}`)) {
            return NextResponse.json({ error: "Photo image is unavailable." }, { status: 404 });
        }
        const fileStat = await stat(absolutePath);
        return new Response(Readable.toWeb(createReadStream(absolutePath)), {
            headers: {
                "Content-Type": contentType,
                "Content-Length": String(fileStat.size),
                "Content-Disposition": `inline; filename="${photo.filePath}"`,
                "Cache-Control": "private, no-store",
                "X-Content-Type-Options": "nosniff",
            },
        });
    }
    catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
            return NextResponse.json({ error: "Photo image is unavailable." }, { status: 404 });
        }
        console.error("Could not retrieve private photo image.", error);
        return NextResponse.json({ error: "Photo image is temporarily unavailable." }, { status: 500 });
    }
}
