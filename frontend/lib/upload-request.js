export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_MULTIPART_BODY_SIZE_BYTES = MAX_IMAGE_SIZE_BYTES + 64 * 1024;

export const SUPPORTED_IMAGE_FORMATS = [
  {
    extension: ".jpg",
    matches: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  },
  {
    extension: ".png",
    matches: (bytes) =>
      bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  },
  {
    extension: ".webp",
    matches: (bytes) =>
      bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP",
  },
];

export function getSupportedImageFormat(bytes) {
  return SUPPORTED_IMAGE_FORMATS.find((format) => format.matches(bytes)) ?? null;
}

export class RequestBodyTooLargeError extends Error {
  constructor() {
    super("Upload request exceeds the maximum allowed size.");
    this.name = "RequestBodyTooLargeError";
  }
}

export async function readLimitedRequestBody(request, maxBytes = MAX_MULTIPART_BODY_SIZE_BYTES) {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    await request.body?.cancel();
    throw new RequestBodyTooLargeError();
  }

  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new RequestBodyTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function parseLimitedMultipartForm(request) {
  const body = await readLimitedRequestBody(request);
  const boundedRequest = new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body,
  });
  return boundedRequest.formData();
}
