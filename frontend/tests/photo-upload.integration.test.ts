import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import { after, before, describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../lib/password";
import { getUploadDirectory } from "../lib/photo-upload";
import { jpegWithGps, validPng } from "./photo-fixtures";

const enabled = Boolean(process.env.PHOTO_TEST_BASE_URL);
const baseUrl = process.env.PHOTO_TEST_BASE_URL ?? "http://127.0.0.1:3000";
const appOrigin = new URL(baseUrl).origin;
const fixtureId = randomUUID();
const password = "Photo-integration-password-2026";
const prisma = new PrismaClient();
const users = {
  admin: { name: "Photo Integration Admin", email: `photo-admin-${fixtureId}@example.test`, role: "ADMIN" as const },
  inspector: { name: "Photo Integration Inspector", email: `photo-inspector-${fixtureId}@example.test`, role: "INSPECTOR" as const },
  otherInspector: { name: "Other Photo Inspector", email: `photo-other-${fixtureId}@example.test`, role: "INSPECTOR" as const },
};
const fixtureUserIds: string[] = [];
const uploadedPhotoIds: string[] = [];
let adminCookie = "";
let inspectorCookie = "";
let otherInspectorCookie = "";
let ipCounter = 0;
let jpegFixture: Buffer;

function request(
  path: string,
  options: RequestInit & { cookie?: string; origin?: string | null } = {},
): Promise<Response> {
  const { cookie, origin = appOrigin, ...init } = options;
  const headers = new Headers(init.headers);
  if (cookie) headers.set("cookie", cookie);
  if (origin) headers.set("origin", origin);
  return fetch(new URL(path, baseUrl), { ...init, headers, redirect: "manual" });
}

async function login(email: string): Promise<string> {
  ipCounter += 1;
  const response = await request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `192.0.2.${ipCounter}` },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie");
  if (!cookie?.startsWith("pothosense_session=")) {
    throw new Error("Login response did not set a session cookie.");
  }
  return cookie.split(";", 1)[0];
}

function formWithImages(): FormData {
  const form = new FormData();
  form.append("files", new Blob([new Uint8Array(jpegFixture)], { type: "image/jpeg" }), "../../unsafe.jpg");
  form.append("files", new Blob([new Uint8Array(validPng)], { type: "image/png" }), "road.png");
  return form;
}

describe("photo upload API integration", { skip: !enabled }, () => {
  before(async () => {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is required when PHOTO_TEST_BASE_URL is set.");
    }
    jpegFixture = await jpegWithGps();
    const passwordHash = await hashPassword(password);
    for (const user of Object.values(users)) {
      const created = await prisma.user.create({
        data: { ...user, passwordHash },
        select: { id: true },
      });
      fixtureUserIds.push(created.id);
    }
    adminCookie = await login(users.admin.email);
    inspectorCookie = await login(users.inspector.email);
    otherInspectorCookie = await login(users.otherInspector.email);
  });

  after(async () => {
    const photos = uploadedPhotoIds.length
      ? await prisma.photo.findMany({
          where: { id: { in: uploadedPhotoIds } },
          select: { filePath: true },
        })
      : [];
    for (const photo of photos) {
      try {
        await unlink(`${getUploadDirectory()}/${photo.filePath}`);
      } catch {
        // The upload route may already have removed a failed file.
      }
    }
    if (uploadedPhotoIds.length > 0) {
      await prisma.photo.deleteMany({ where: { id: { in: uploadedPhotoIds } } });
    }
    if (fixtureUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: fixtureUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("rejects unauthenticated and cross-origin upload attempts", async () => {
    assert.equal(
      (await request("/api/photos", { method: "POST", body: formWithImages() })).status,
      401,
    );
    assert.equal(
      (
        await request("/api/photos", {
          method: "POST",
          cookie: inspectorCookie,
          origin: "https://attacker.example.test",
          body: formWithImages(),
        })
      ).status,
      403,
    );
  });

  it("accepts multiple JPEG and PNG files and stores pending Photo records", async () => {
    const response = await request("/api/photos", {
      method: "POST",
      cookie: inspectorCookie,
      body: formWithImages(),
    });
    assert.equal(response.status, 201);
    const body = (await response.json()) as {
      results: Array<{ success: boolean; photo: { id: string; processingStatus: string } }>;
    };
    assert.equal(body.results.length, 2);
    assert.ok(body.results.every((result) => result.success));
    uploadedPhotoIds.push(...body.results.map((result) => result.photo.id));

    const photos = await prisma.photo.findMany({
      where: { id: { in: uploadedPhotoIds } },
      orderBy: { filePath: "asc" },
    });
    assert.equal(photos.length, 2);
    assert.ok(photos.every((photo) => photo.uploadedById === fixtureUserIds[1]));
    assert.ok(photos.every((photo) => photo.processingStatus === "PENDING"));
    assert.ok(photos.every((photo) => /^[0-9a-f-]{36}\.(jpg|png)$/.test(photo.filePath)));
    assert.ok(
      photos.some(
        (photo) =>
          photo.latitude !== null &&
          Math.abs(Number(photo.latitude.toString()) - 37.775) < 0.000001,
      ),
    );
    assert.ok(photos.some((photo) => photo.latitude === null && photo.longitude === null));
  });

  it("allows administrators to upload photos", async () => {
    const form = new FormData();
    form.append("files", new Blob([new Uint8Array(validPng)], { type: "image/png" }), "admin.png");
    const response = await request("/api/photos", {
      method: "POST",
      cookie: adminCookie,
      body: form,
    });
    assert.equal(response.status, 201);
    const body = (await response.json()) as {
      results: Array<{ success: boolean; photo: { id: string; processingStatus: string } }>;
    };
    assert.equal(body.results[0].success, true);
    assert.equal(body.results[0].photo.processingStatus, "PENDING");
    uploadedPhotoIds.push(body.results[0].photo.id);
    const stored = await prisma.photo.findUniqueOrThrow({
      where: { id: body.results[0].photo.id },
    });
    assert.equal(stored.uploadedById, fixtureUserIds[0]);
  });

  it("allows inspectors their own images, administrators all images, and hides other inspectors' images", async () => {
    const photoId = uploadedPhotoIds[0];
    assert.equal((await request(`/api/photos/${photoId}/image`)).status, 401);
    const ownImage = await request(`/api/photos/${photoId}/image`, { cookie: inspectorCookie });
    assert.equal(ownImage.status, 200);
    assert.equal(ownImage.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(Buffer.from(await ownImage.arrayBuffer()), jpegFixture);
    assert.equal(
      (
        await request(`/api/photos/${photoId}/image`, {
          cookie: otherInspectorCookie,
        })
      ).status,
      404,
    );
    assert.equal(
      (await request(`/api/photos/${photoId}/image`, { cookie: adminCookie })).status,
      200,
    );
  });

  it("rejects uploads from an inspector after their account is deactivated", async () => {
    const response = await request(`/api/admin/users/${fixtureUserIds[2]}`, {
      method: "PATCH",
      cookie: adminCookie,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(response.status, 200);
    assert.equal(
      (
        await request("/api/photos", {
          method: "POST",
          cookie: otherInspectorCookie,
          body: formWithImages(),
        })
      ).status,
      401,
    );
  });
});
