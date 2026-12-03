import assert from "node:assert/strict";
import { it } from "node:test";
import { extractGpsMetadata } from "../lib/photo-metadata.js";
import {
  getSupportedImageFormat,
  MAX_IMAGE_SIZE_BYTES,
  parseLimitedMultipartForm,
  readLimitedRequestBody,
  RequestBodyTooLargeError,
} from "../lib/upload-request.js";

function jpegWithGps({
  latitude = [49, 16, 0],
  latitudeRef = "N",
  longitude = [123, 7, 0],
  longitudeRef = "W",
  gpsDop = [3, 2],
} = {}) {
  const tiff = Buffer.alloc(148);
  tiff.write("II", 0, "ascii");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x8825, 10);
  tiff.writeUInt16LE(4, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt32LE(26, 18);
  tiff.writeUInt16LE(5, 26);

  function writeAsciiEntry(position, tag, value) {
    tiff.writeUInt16LE(tag, position);
    tiff.writeUInt16LE(2, position + 2);
    tiff.writeUInt32LE(2, position + 4);
    tiff.write(`${value}\0`, position + 8, "ascii");
  }
  function writeRationalEntry(position, tag, values, dataOffset) {
    tiff.writeUInt16LE(tag, position);
    tiff.writeUInt16LE(5, position + 2);
    tiff.writeUInt32LE(values.length, position + 4);
    tiff.writeUInt32LE(dataOffset, position + 8);
    values.forEach(([numerator, denominator], index) => {
      tiff.writeUInt32LE(numerator, dataOffset + index * 8);
      tiff.writeUInt32LE(denominator, dataOffset + index * 8 + 4);
    });
  }

  writeAsciiEntry(28, 1, latitudeRef);
  writeRationalEntry(40, 2, latitude.map((value) => [value, 1]), 92);
  writeAsciiEntry(52, 3, longitudeRef);
  writeRationalEntry(64, 4, longitude.map((value) => [value, 1]), 116);
  writeRationalEntry(76, 11, [gpsDop], 140);
  tiff.writeUInt32LE(0, 88);

  const payload = Buffer.concat([Buffer.from("Exif\0\0", "binary"), tiff]);
  const marker = Buffer.alloc(4);
  marker[0] = 0xff;
  marker[1] = 0xe1;
  marker.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    marker,
    payload,
    Buffer.from([0xff, 0xd9]),
  ]);
}

function requestWithStream({ chunks, contentLength }) {
  let cancelled = false;
  let chunkIndex = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (chunkIndex === chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(new Uint8Array(chunks[chunkIndex]));
      chunkIndex += 1;
    },
    cancel() {
      cancelled = true;
    },
  }, { highWaterMark: 0 });
  const request = new Request("https://app.example.test/api/photos", {
    method: "POST",
    headers: contentLength === undefined ? {} : { "content-length": String(contentLength) },
    body: stream,
    duplex: "half",
  });
  return { request, wasCancelled: () => cancelled };
}

it("enforces actual request size when Content-Length is missing and cancels oversized streams", async () => {
  const { request, wasCancelled } = requestWithStream({
    chunks: ["123", "456"],
  });
  await assert.rejects(
    readLimitedRequestBody(request, 5),
    RequestBodyTooLargeError,
  );
  assert.equal(wasCancelled(), true);
});

it("enforces actual request size when Content-Length is smaller than the body", async () => {
  const { request, wasCancelled } = requestWithStream({
    chunks: ["123", "456"],
    contentLength: 1,
  });
  await assert.rejects(
    readLimitedRequestBody(request, 5),
    RequestBodyTooLargeError,
  );
  assert.equal(wasCancelled(), true);
});

it("cancels the request stream when Content-Length exceeds the limit", async () => {
  const { request, wasCancelled } = requestWithStream({
    chunks: ["123"],
    contentLength: 6,
  });
  await assert.rejects(
    readLimitedRequestBody(request, 5),
    RequestBodyTooLargeError,
  );
  assert.equal(wasCancelled(), true);
});

it("retains JPEG, PNG, and WebP signature validation and the 10 MiB image limit", () => {
  assert.equal(getSupportedImageFormat(Buffer.from([0xff, 0xd8, 0xff])).extension, ".jpg");
  assert.equal(
    getSupportedImageFormat(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])).extension,
    ".png",
  );
  assert.equal(getSupportedImageFormat(Buffer.from("RIFF0000WEBP")).extension, ".webp");
  assert.equal(getSupportedImageFormat(Buffer.from("not an image")), null);
  assert.equal(MAX_IMAGE_SIZE_BYTES, 10 * 1024 * 1024);
});

it("parses a multipart file only after the request stream passes the body limit", async () => {
  const form = new FormData();
  form.set("file", new Blob([Buffer.from([0xff, 0xd8, 0xff])]), "road.jpg");
  const request = new Request("https://app.example.test/api/photos", {
    method: "POST",
    body: form,
  });
  const parsed = await parseLimitedMultipartForm(request);
  assert.equal(parsed.get("file").size, 3);
});

it("extracts coordinates and GPS dilution of precision without modifying the source image", async () => {
  const image = jpegWithGps();
  const original = Buffer.from(image);
  assert.deepEqual(await extractGpsMetadata(image), {
    latitude: 49 + 16 / 60,
    longitude: -(123 + 7 / 60),
    gpsAccuracy: 1.5,
  });
  assert.deepEqual(image, original);
});

it("returns null GPS fields when EXIF GPS is absent", async () => {
  assert.deepEqual(await extractGpsMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), {
    latitude: null,
    longitude: null,
    gpsAccuracy: null,
  });
});

it("returns null GPS fields when EXIF coordinates are outside valid ranges", async () => {
  const image = jpegWithGps({ latitude: [91, 0, 0] });
  assert.deepEqual(await extractGpsMetadata(image), {
    latitude: null,
    longitude: null,
    gpsAccuracy: null,
  });
});
