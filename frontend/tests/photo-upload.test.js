import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { extractGps, PhotoUploadValidationError, resolveUploadDirectory, saveUploadedPhoto, } from "../lib/photo-upload.js";
import { jpegWithGps, validPng } from "./photo-fixtures.js";
import {
    MultipartRequestTooLargeError,
    readMultipartRequestBody,
    getMaxMultipartRequestSizeBytes,
    MULTIPART_OVERHEAD_BYTES,
    MAX_UPLOAD_FILES,
} from "../lib/photo-upload.js";
function input(name, type, bytes) {
    return { name, type, bytes };
}
describe("photo upload validation and storage", () => {
    it("computes the hard multipart body limit from per-image and batch limits", () => {
        assert.equal(getMaxMultipartRequestSizeBytes(10 * 1024 * 1024), 10 * 1024 * 1024 * MAX_UPLOAD_FILES + MULTIPART_OVERHEAD_BYTES);
    });
    it("rejects oversized streams with valid, missing, and invalid Content-Length values", async () => {
        const maxRequestSize = 128;
        for (const contentLength of ["300", "1", null, "not-a-size"]) {
            const headers = new Headers({ "content-type": "multipart/form-data; boundary=test" });
            if (contentLength !== null)
                headers.set("content-length", contentLength);
            const stream = new ReadableStream({
                start(controller) {
                    controller.enqueue(new Uint8Array(256));
                    controller.close();
                },
            });
            const request = new Request("http://localhost/api/photos", {
                method: "POST",
                headers,
                body: stream,
                duplex: "half",
            });
            await assert.rejects(readMultipartRequestBody(request, maxRequestSize), MultipartRequestTooLargeError);
        }
    });
    it("cancels the request stream immediately after the hard limit is exceeded", async () => {
        let cancelled = false;
        const stream = new ReadableStream({
            start(controller) {
                controller.enqueue(new Uint8Array(129));
            },
            cancel() {
                cancelled = true;
            },
        });
        const request = new Request("http://localhost/api/photos", {
            method: "POST",
            headers: {
                "content-type": "multipart/form-data; boundary=test",
                "content-length": "1",
            },
            body: stream,
            duplex: "half",
        });
        await assert.rejects(readMultipartRequestBody(request, 128), MultipartRequestTooLargeError);
        assert.equal(cancelled, true);
    });
    it("rejects upload directories inside frontend/public", () => {
        const root = path.join(os.tmpdir(), "pothosense");
        assert.throws(() => resolveUploadDirectory("./public/photos", root), /outside frontend\/public/);
        assert.throws(() => resolveUploadDirectory("./frontend/public/photos", root), /outside frontend\/public/);
        assert.equal(resolveUploadDirectory("../data/uploads", path.join(root, "frontend")), path.join(root, "data/uploads"));
    });
    it("stores valid JPEG and PNG uploads under randomized names", async () => {
        const directory = await mkdtemp(path.join(os.tmpdir(), "pothosense-upload-"));
        try {
            const saved = await Promise.all([
                saveUploadedPhoto({
                    input: input("../../unsafe-name.jpg", "image/jpeg", await jpegWithGps()),
                    maxFileSizeBytes: 1024 * 1024,
                    uploadDirectory: directory,
                    uploadedById: "inspector-id",
                    createPhoto: async (data) => ({ id: data.filePath }),
                }),
                saveUploadedPhoto({
                    input: input("road.png", "image/png", validPng),
                    maxFileSizeBytes: 1024 * 1024,
                    uploadDirectory: directory,
                    uploadedById: "inspector-id",
                    createPhoto: async (data) => ({ id: data.filePath }),
                }),
            ]);
            assert.equal(saved.length, 2);
            assert.notEqual(saved[0].filePath, "../../unsafe-name.jpg");
            assert.match(saved[0].filePath, /^[0-9a-f-]{36}\.jpg$/);
            assert.match(saved[1].filePath, /^[0-9a-f-]{36}\.png$/);
            assert.deepEqual((await readdir(directory)).sort(), saved.map((item) => item.filePath).sort());
            assert.deepEqual(await readFile(path.join(directory, saved[1].filePath)), validPng);
            assert.equal(saved[0].gps?.latitude, 37.775);
            assert.equal(saved[0].gps?.longitude, -122.44166666666668);
            assert.equal(saved[0].gps?.accuracy, 5);
            assert.equal(saved[1].gps, null);
        }
        finally {
            await rm(directory, { recursive: true, force: true });
        }
    });
    it("rejects unsupported, mismatched, malformed, empty, and oversized uploads", async () => {
        const directory = await mkdtemp(path.join(os.tmpdir(), "pothosense-upload-"));
        const damagedPng = Buffer.from(validPng);
        damagedPng[damagedPng.indexOf(Buffer.from("IDAT")) + 4] ^= 0xff;
        const cases = [
            input("road.gif", "image/gif", Buffer.from("GIF89a")),
            input("road.jpg", "image/png", await jpegWithGps()),
            input("fake.jpg", "image/jpeg", Buffer.from("not a JPEG")),
            input("road.png", "image/png", Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
            input("damaged.png", "image/png", damagedPng),
            input("empty.png", "image/png", Buffer.alloc(0)),
            input("too-large.png", "image/png", validPng),
        ];
        try {
            for (let index = 0; index < cases.length; index += 1) {
                await assert.rejects(saveUploadedPhoto({
                    input: cases[index],
                    maxFileSizeBytes: index === cases.length - 1 ? 1 : 1024 * 1024,
                    uploadDirectory: directory,
                    uploadedById: "inspector-id",
                    createPhoto: async (data) => ({ id: data.filePath }),
                }), PhotoUploadValidationError);
            }
            assert.deepEqual(await readdir(directory), []);
        }
        finally {
            await rm(directory, { recursive: true, force: true });
        }
    });
    it("returns nullable GPS when EXIF metadata is missing or invalid", async () => {
        assert.equal(await extractGps(validPng), null);
        assert.equal(await extractGps(Buffer.from("not-an-image")), null);
        assert.equal(await extractGps(await jpegWithGps(91)), null);
    });
    it("cleans up the stored file when the database write fails", async () => {
        const directory = await mkdtemp(path.join(os.tmpdir(), "pothosense-upload-"));
        try {
            await assert.rejects(saveUploadedPhoto({
                input: input("road.jpg", "image/jpeg", await jpegWithGps()),
                maxFileSizeBytes: 1024 * 1024,
                uploadDirectory: directory,
                uploadedById: "inspector-id",
                createPhoto: async () => {
                    throw new Error("database unavailable");
                },
            }), /database unavailable/);
            assert.deepEqual(await readdir(directory), []);
        }
        finally {
            await rm(directory, { recursive: true, force: true });
        }
    });
});
