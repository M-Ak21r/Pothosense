import { readFile } from "node:fs/promises";
import path from "node:path";
import { getUploadDirectory } from "./upload-storage.js";

const PROCESSING_TIMEOUT_MS = 60_000;

export function estimateSeverity(box, image) {
  const boxWidth = Math.max(0, box.x_max - box.x_min);
  const boxHeight = Math.max(0, box.y_max - box.y_min);
  const fraction = (boxWidth * boxHeight) / (image.width * image.height);
  if (fraction >= 0.05) return "CRITICAL";
  if (fraction >= 0.01) return "MEDIUM";
  return "LOW";
}

function failureFor(error) {
  if (error?.name === "TimeoutError" || error?.name === "AbortError") {
    return { status: 504, message: "AI processing timed out. Retry the photo." };
  }
  if (error?.name === "AIServiceUnavailable" || error instanceof TypeError) {
    return { status: 503, message: "AI service is unavailable. Retry the photo." };
  }
  return { status: 502, message: "AI processing failed. Retry the photo." };
}

function validDetectionResult(result) {
  if (
    !result ||
    !Array.isArray(result.detections) ||
    !Number.isInteger(result.detection_count) ||
    result.detection_count !== result.detections.length ||
    !Number.isFinite(result.image?.width) ||
    !Number.isFinite(result.image?.height) ||
    result.image.width <= 0 ||
    result.image.height <= 0 ||
    typeof result.model?.id !== "string" ||
    result.model.id.length === 0 ||
    typeof result.model?.version !== "string" ||
    result.model.version.length === 0
  ) {
    return false;
  }
  return result.detections.every((detection) => {
    const box = detection.bounding_box;
    return (
      typeof box === "object" &&
      box !== null &&
      ["x_min", "y_min", "x_max", "y_max"].every((key) => Number.isFinite(box[key])) &&
      box.x_min >= 0 &&
      box.y_min >= 0 &&
      box.x_max > box.x_min &&
      box.y_max > box.y_min &&
      box.x_max <= result.image.width &&
      box.y_max <= result.image.height &&
      Number.isFinite(detection.confidence) &&
      detection.confidence >= 0 &&
      detection.confidence <= 1
    );
  });
}

export async function processPhoto({
  photoId,
  userId,
  prisma,
  uploadDirectory,
  serviceUrl = process.env.AI_SERVICE_URL,
  serviceToken = process.env.AI_SERVICE_TOKEN,
  fetchImpl = fetch,
  timeoutMs = PROCESSING_TIMEOUT_MS,
}) {
  const photo = await prisma.photo.findFirst({
    where: { id: photoId, uploadedById: userId },
  });
  if (!photo) return { status: 404, body: { error: "Photo not found." } };
  if (!["PENDING", "FAILED"].includes(photo.processingStatus)) {
    return { status: 409, body: { error: "Photo is not available for processing." } };
  }
  const configuredServiceUrl = typeof serviceUrl === "string" ? serviceUrl.trim() : "";
  const configuredServiceToken = typeof serviceToken === "string" ? serviceToken.trim() : "";
  if (!configuredServiceUrl || !configuredServiceToken) {
    return {
      status: 503,
      body: {
        error: "AI service configuration is incomplete. Contact your administrator.",
        code: "AI_SERVICE_CONFIGURATION",
      },
    };
  }

  const claim = await prisma.photo.updateMany({
    where: {
      id: photoId,
      uploadedById: userId,
      processingStatus: photo.processingStatus,
    },
    data: { processingStatus: "PROCESSING", processingError: null },
  });
  if (claim.count !== 1) {
    return { status: 409, body: { error: "Photo is already being processed." } };
  }

  let result;
  try {
    const privateDirectory = getUploadDirectory(uploadDirectory);
    const resolvedPhotoPath = path.resolve(/*turbopackIgnore: true*/ photo.filePath);
    if (!resolvedPhotoPath.startsWith(`${privateDirectory}${path.sep}`)) {
      throw new Error("Stored photo is outside the private upload directory.");
    }
    const bytes = await readFile(resolvedPhotoPath);
    const extension = path.extname(resolvedPhotoPath).toLowerCase();
    const mediaType = {
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
    }[extension];
    if (!mediaType) throw new Error("Stored photo has an unsupported format.");

    const form = new FormData();
    form.append("file", new Blob([bytes], { type: mediaType }), path.basename(resolvedPhotoPath));
    const response = await fetchImpl(`${configuredServiceUrl.replace(/\/+$/, "")}/detect`, {
      method: "POST",
      body: form,
      headers: { authorization: `Bearer ${configuredServiceToken}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      const error = new Error("AI service returned an error.");
      error.name = response.status >= 500 ? "AIServiceUnavailable" : "AIServiceError";
      throw error;
    }
    result = await response.json();
    if (!validDetectionResult(result)) throw new Error("Invalid AI response.");
  } catch (error) {
    const failure = failureFor(error);
    await prisma.photo.updateMany({
      where: { id: photoId, processingStatus: "PROCESSING" },
      data: { processingStatus: "FAILED", processingError: failure.message },
    });
    return {
      status: failure.status,
      body: { error: failure.message, processingStatus: "FAILED", retryable: true },
    };
  }

  const modelVersion = `${result.model.id}@${result.model.version}`;
  const reports = result.detections.map((detection) => ({
    photoId,
    boundingBox: detection.bounding_box,
    confidence: detection.confidence,
    severity: estimateSeverity(detection.bounding_box, result.image),
  }));
  try {
    await prisma.$transaction(async (transaction) => {
      await transaction.potholeReport.deleteMany({ where: { photoId } });
      if (reports.length > 0) {
        await transaction.potholeReport.createMany({ data: reports });
      }
      await transaction.photo.update({
        where: { id: photoId },
        data: {
          processingStatus: "COMPLETED",
          processingError: null,
          modelVersion,
          imageWidth: result.image.width,
          imageHeight: result.image.height,
        },
      });
    });
  } catch (error) {
    console.error("Could not save photo detection results", photoId, error);
    await prisma.photo.updateMany({
      where: { id: photoId, processingStatus: "PROCESSING" },
      data: {
        processingStatus: "FAILED",
        processingError: "Could not save detections. Retry the photo.",
      },
    });
    return {
      status: 503,
      body: {
        error: "Could not save detections. Retry the photo.",
        processingStatus: "FAILED",
        retryable: true,
      },
    };
  }

  return {
    status: 200,
    body: {
      photoId,
      processingStatus: "COMPLETED",
      detectionCount: result.detection_count,
      detections: reports.map(({ boundingBox, confidence, severity }) => ({
        boundingBox,
        confidence,
        severity,
      })),
      model: result.model,
    },
  };
}
