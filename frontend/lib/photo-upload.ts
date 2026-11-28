import { randomUUID } from "node:crypto";
import { mkdir, realpath, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import * as exifr from "exifr";
import sharp from "sharp";

export const MAX_UPLOAD_FILES = 10;
export const DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export class PhotoUploadValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhotoUploadValidationError";
  }
}

export type PhotoUploadInput = {
  name: string;
  type: string;
  bytes: Buffer;
};

export type ExtractedGps = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
};

export function getMaxUploadFileSizeBytes(): number {
  const configured = process.env.MAX_UPLOAD_FILE_SIZE_BYTES;
  if (!configured) return DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES;
  const parsed = Number(configured);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error("MAX_UPLOAD_FILE_SIZE_BYTES must be a positive safe integer.");
  }
  return parsed;
}

export function getUploadDirectory(): string {
  return resolveUploadDirectory(process.env.UPLOAD_DIRECTORY, process.cwd());
}

export function resolveUploadDirectory(configuredPath: string | undefined, workingDirectory: string): string {
  const directory = path.resolve(/*turbopackIgnore: true*/ workingDirectory, configuredPath || "../data/uploads");
  const publicDirectories = [
    path.resolve(workingDirectory, "public"),
    path.resolve(workingDirectory, "frontend", "public"),
  ];
  if (
    publicDirectories.some(
      (publicDirectory) =>
        directory === publicDirectory || directory.startsWith(`${publicDirectory}${path.sep}`),
    )
  ) {
    throw new Error("UPLOAD_DIRECTORY must be outside frontend/public.");
  }
  return directory;
}

function getImageFormat(input: PhotoUploadInput): "jpeg" | "png" {
  const extension = path.extname(input.name).toLowerCase();
  const jpegExtension = extension === ".jpg" || extension === ".jpeg";
  const pngExtension = extension === ".png";
  const jpegMime = input.type === "image/jpeg";
  const pngMime = input.type === "image/png";

  if (!input.bytes.length) {
    throw new PhotoUploadValidationError("The selected file is empty.");
  }
  if (!jpegExtension && !pngExtension) {
    throw new PhotoUploadValidationError("Only JPEG and PNG images are supported.");
  }
  if ((jpegExtension && !jpegMime) || (pngExtension && !pngMime)) {
    throw new PhotoUploadValidationError("The file extension and image type do not match.");
  }
  if (
    jpegExtension &&
    !(input.bytes[0] === 0xff && input.bytes[1] === 0xd8 && input.bytes[2] === 0xff)
  ) {
    throw new PhotoUploadValidationError("The JPEG image signature is invalid.");
  }
  if (
    pngExtension &&
    !input.bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    throw new PhotoUploadValidationError("The PNG image signature is invalid.");
  }
  return jpegExtension ? "jpeg" : "png";
}

async function validateDecodedImage(bytes: Buffer, expectedFormat: "jpeg" | "png"): Promise<void> {
  try {
    const options = { failOn: "error" as const, limitInputPixels: 40_000_000 };
    const metadata = await sharp(bytes, options).metadata();
    if (
      metadata.format !== expectedFormat ||
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > 40_000_000
    ) {
      throw new Error("Image metadata is invalid.");
    }
    await sharp(bytes, options).stats();
  } catch {
    throw new PhotoUploadValidationError(
      `The ${expectedFormat.toUpperCase()} image is malformed or exceeds the supported dimensions.`,
    );
  }
}

export async function extractGps(bytes: Buffer): Promise<ExtractedGps | null> {
  try {
    const [coordinates, tags] = await Promise.all([
      exifr.gps(bytes),
      exifr.parse(bytes, { gps: true }),
    ]);
    const { latitude, longitude } = coordinates;
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return null;
    }

    const candidateAccuracy = tags?.GPSHPositioningError;
    const accuracy =
      typeof candidateAccuracy === "number" &&
      Number.isFinite(candidateAccuracy) &&
      candidateAccuracy >= 0 &&
      candidateAccuracy <= 999_999.99
        ? candidateAccuracy
        : null;
    return { latitude, longitude, accuracy };
  } catch {
    return null;
  }
}

export async function saveUploadedPhoto<T extends { id: string }>(options: {
  input: PhotoUploadInput;
  maxFileSizeBytes: number;
  uploadDirectory: string;
  uploadedById: string;
  createPhoto: (data: {
    uploadedById: string;
    filePath: string;
    latitude: number | null;
    longitude: number | null;
    gpsAccuracy: number | null;
  }) => Promise<T>;
}): Promise<{ photo: T; filePath: string; gps: ExtractedGps | null }> {
  const format = getImageFormat(options.input);
  if (options.input.bytes.length > options.maxFileSizeBytes) {
    throw new PhotoUploadValidationError(
      `Each image must be no larger than ${options.maxFileSizeBytes} bytes.`,
    );
  }

  await validateDecodedImage(options.input.bytes, format);
  const gps = await extractGps(options.input.bytes);
  const filePath = `${randomUUID()}.${format === "jpeg" ? "jpg" : "png"}`;
  resolveUploadDirectory(options.uploadDirectory, process.cwd());
  await mkdir(options.uploadDirectory, { recursive: true, mode: 0o700 });
  const uploadDirectory = await realpath(options.uploadDirectory);
  resolveUploadDirectory(uploadDirectory, process.cwd());
  const absolutePath = path.join(/*turbopackIgnore: true*/ uploadDirectory, filePath);
  await writeFile(absolutePath, options.input.bytes, { flag: "wx", mode: 0o600 });

  try {
    const photo = await options.createPhoto({
      uploadedById: options.uploadedById,
      filePath,
      latitude: gps?.latitude ?? null,
      longitude: gps?.longitude ?? null,
      gpsAccuracy: gps?.accuracy ?? null,
    });
    return { photo, filePath, gps };
  } catch (error) {
    await unlink(absolutePath);
    throw error;
  }
}
