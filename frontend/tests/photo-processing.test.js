import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, it } from "node:test";
import { processPhoto } from "../lib/photo-processing.js";
import { getUploadDirectory } from "../lib/upload-storage.js";

const temporaryDirectories = [];
const photoId = "c57d55a7-6a9c-4698-a67c-e493bc4801ce";
const userId = "4e2f1e68-ff06-4538-a6d0-8d35f782f88e";

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) =>
    rm(directory, { recursive: true, force: true }),
  ));
});

it("rejects public web-root upload directories", () => {
  assert.throws(
    () => getUploadDirectory(path.join(process.cwd(), "public", "uploads")),
    /outside frontend\/public/,
  );
});

async function setupPhoto(status = "PENDING") {
  const directory = await mkdtemp(path.join(os.tmpdir(), "pothosense-photo-"));
  temporaryDirectories.push(directory);
  const filePath = path.join(directory, `${photoId}.jpg`);
  await writeFile(filePath, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  const state = {
    photo: {
      id: photoId,
      uploadedById: userId,
      filePath,
      processingStatus: status,
      processingError: null,
      modelVersion: null,
    },
    reports: [],
  };
  const prisma = {
    photo: {
      findFirst: async () => ({ ...state.photo }),
      updateMany: async ({ where, data }) => {
        if (
          state.photo.id !== where.id ||
          (where.uploadedById && state.photo.uploadedById !== where.uploadedById) ||
          state.photo.processingStatus !== where.processingStatus
        ) return { count: 0 };
        Object.assign(state.photo, data);
        return { count: 1 };
      },
      update: async ({ data }) => Object.assign(state.photo, data),
    },
    potholeReport: {
      deleteMany: async () => {
        state.reports = [];
      },
      createMany: async ({ data }) => {
        state.reports.push(...data.map((report, index) => ({ id: `report-${index}`, ...report })));
      },
    },
    $transaction: async (callback) => callback(prisma),
  };
  return { directory, state, prisma };
}

function detectionResponse(detections = []) {
  return {
    ok: true,
    json: async () => ({
      detections,
      detection_count: detections.length,
      image: { width: 1000, height: 1000 },
      model: { id: "pothole-model", version: "abc123" },
    }),
  };
}

it("returns a configuration error before claiming a photo when the AI token is missing", async () => {
  const { directory, state, prisma } = await setupPhoto();
  const result = await processPhoto({
    photoId,
    userId,
    prisma,
    uploadDirectory: directory,
    serviceUrl: "http://ai-service",
    serviceToken: "",
    fetchImpl: async () => {
      throw new Error("Inference must not be called with missing configuration.");
    },
  });

  assert.equal(result.status, 503);
  assert.equal(result.body.code, "AI_SERVICE_CONFIGURATION");
  assert.equal(state.photo.processingStatus, "PENDING");
});

it("returns a configuration error when the AI URL is missing", async () => {
  const { directory, state, prisma } = await setupPhoto();
  const result = await processPhoto({
    photoId,
    userId,
    prisma,
    uploadDirectory: directory,
    serviceUrl: "",
    serviceToken: "test-service-token",
  });

  assert.equal(result.status, 503);
  assert.equal(result.body.code, "AI_SERVICE_CONFIGURATION");
  assert.equal(state.photo.processingStatus, "PENDING");
});

it("stores multiple detections and completes processing", async () => {
  const { directory, state, prisma } = await setupPhoto();
  const detections = [
    { bounding_box: { x_min: 0, y_min: 0, x_max: 250, y_max: 250 }, confidence: 0.9 },
    { bounding_box: { x_min: 300, y_min: 300, x_max: 450, y_max: 450 }, confidence: 0.8 },
    { bounding_box: { x_min: 600, y_min: 600, x_max: 650, y_max: 650 }, confidence: 0.7 },
  ];
  const result = await processPhoto({
    photoId,
    userId,
    prisma,
    uploadDirectory: directory,
    serviceUrl: "http://ai-service",
    serviceToken: "test-service-token",
    fetchImpl: async () => detectionResponse(detections),
  });

  assert.equal(result.status, 200);
  assert.equal(result.body.detectionCount, 3);
  assert.equal(state.photo.processingStatus, "COMPLETED");
  assert.equal(state.photo.modelVersion, "pothole-model@abc123");
  assert.equal(state.photo.imageWidth, 1000);
  assert.equal(state.photo.imageHeight, 1000);
  assert.deepEqual(state.reports.map((report) => report.severity), ["CRITICAL", "MEDIUM", "LOW"]);
});

it("marks AI service outages failed without deleting the original and retries", async () => {
  const { directory, state, prisma } = await setupPhoto();
  const failed = await processPhoto({
    photoId,
    userId,
    prisma,
    uploadDirectory: directory,
    serviceUrl: "http://ai-service",
    serviceToken: "test-service-token",
    fetchImpl: async () => {
      throw new TypeError("fetch failed");
    },
  });

  assert.equal(failed.status, 503);
  assert.equal(failed.body.retryable, true);
  assert.equal(state.photo.processingStatus, "FAILED");
  assert.equal(state.photo.filePath, path.join(directory, `${photoId}.jpg`));

  const retried = await processPhoto({
    photoId,
    userId,
    prisma,
    uploadDirectory: directory,
    serviceUrl: "http://ai-service",
    serviceToken: "test-service-token",
    fetchImpl: async () => detectionResponse(),
  });
  assert.equal(retried.status, 200);
  assert.equal(state.photo.processingStatus, "COMPLETED");
});

it("records timeouts as retryable failures", async () => {
  const { directory, state, prisma } = await setupPhoto();
  const result = await processPhoto({
    photoId,
    userId,
    prisma,
    uploadDirectory: directory,
    serviceUrl: "http://ai-service",
    serviceToken: "test-service-token",
    fetchImpl: async () => {
      const error = new Error("timed out");
      error.name = "TimeoutError";
      throw error;
    },
  });

  assert.equal(result.status, 504);
  assert.equal(result.body.retryable, true);
  assert.equal(state.photo.processingStatus, "FAILED");
  assert.match(state.photo.processingError, /timed out/i);
});

it("stores an empty result as completed without creating reports", async () => {
  const { directory, state, prisma } = await setupPhoto();
  const result = await processPhoto({
    photoId,
    userId,
    prisma,
    uploadDirectory: directory,
    serviceUrl: "http://ai-service",
    serviceToken: "test-service-token",
    fetchImpl: async () => detectionResponse(),
  });

  assert.equal(result.status, 200);
  assert.equal(result.body.detectionCount, 0);
  assert.equal(state.photo.processingStatus, "COMPLETED");
  assert.deepEqual(state.reports, []);
});
