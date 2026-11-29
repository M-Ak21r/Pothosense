# API

The Next.js application exposes authentication, administrator account-management, and private photo-upload/retrieval APIs. There is no public registration endpoint, report API, or maintenance-ticket API.

All JSON request bodies are validated server-side. User listings and mutations return only name, email, role, activity state, and creation time; password hashes and session tokens are never returned. Browser mutations reject missing or mismatched `Origin` headers. The expected origin uses the request host/protocol, including trusted `X-Forwarded-Host` and `X-Forwarded-Proto` when present. The session cookie is HTTP-only, SameSite=Lax, and Secure in production.

## Authentication routes

- `POST /api/auth/login` — body: `{"email":"...","password":"..."}`. Normalizes email and verifies the active account and password. On success, sets the session cookie and returns `{"success":true}`. Invalid/inactive credentials return the same generic `401` error. More than five attempts per normalized email or 30 attempts per client IP in a 15-minute window return generic `429` with a `Retry-After` header.
- `POST /api/auth/logout` — requires a same-origin `Origin` header, deletes the current database session, and expires the session cookie. Returns `{"success":true}`.

## Administrator user routes

Every `/api/admin/users` route independently requires an active `ADMIN` session. Unauthenticated requests receive `401`; an inspector receives `403`.

- `GET /api/admin/users` — returns users ordered by creation time, with `id`, `name`, `email`, `role`, `isActive`, and `createdAt`.
- `POST /api/admin/users` — body: `{"name":"...","email":"...","password":"...","role":"INSPECTOR"}` (role may also be `ADMIN`). Passwords must be at least 12 characters and no more than 72 UTF-8 bytes. Returns `201` with the safe user fields; duplicate email returns `409`.
- `PATCH /api/admin/users/{id}` — body contains `role` and/or `isActive`. Role changes and deactivation/reactivation revoke all sessions for that account. The last active administrator cannot be demoted or deactivated; administrators cannot change their own access.

Both mutating admin routes require a same-origin `Origin` header. `GET /api/admin/users` is read-only and does not require an Origin header.

## Photo routes

- `POST /api/photos` — requires an active `INSPECTOR` or `ADMIN` session and a same-origin `Origin` header. Send `multipart/form-data` with one or more repeated `files` fields. Accepts JPEG (`.jpg`/`.jpeg`, `image/jpeg`) and PNG (`.png`, `image/png`), at most 10 files per request and at most `MAX_UPLOAD_FILE_SIZE_BYTES` bytes per image (default `10485760`, 10 MiB). The server checks extension, MIME type, file signature, fully decodes the image, and rejects images above 40 megapixels; browser filenames are never used as storage paths. Valid files are saved in `UPLOAD_DIRECTORY` (default `../data/uploads` relative to the frontend working directory) under randomized names and inserted as `PENDING` photos. The original bytes remain unchanged. EXIF GPS coordinates are range-checked and saved when available; missing/invalid GPS becomes `null`. GPS horizontal positioning error is saved as `gpsAccuracy` when the EXIF tag is available.

  The hard multipart request-body limit is `(MAX_UPLOAD_FILE_SIZE_BYTES × 10) + 1048576` bytes. With the default per-image limit, the maximum is `105906176` bytes (101 MiB). The server first checks a valid numeric `Content-Length` header, but also reads the body in bounded chunks and cancels/rejects as soon as the limit is exceeded. Missing, malformed, understated, overstated, and inaccurate `Content-Length` values do not bypass the stream limit. Oversized bodies return `413` before `request.formData()` parsing. Multipart overhead is included in the 1 MiB allowance. Bounded chunks are replayed as a stream to the multipart parser instead of being copied into an additional full-size contiguous buffer.

  A successful batch returns `201` with a `results` array containing safe `photo` metadata (`id`, `uploadedAt`, `processingStatus`, `latitude`, `longitude`, and `gpsAccuracy`; decimal fields are strings or `null`). If some files fail and others succeed, the response is `207` with one success/error result per submitted file. If all files fail validation, the response is `400`; if storage/database failures prevent all files from succeeding, it is `500`. File-level errors are generic and do not include server paths or database details. No AI inference is invoked.

- `GET /api/photos/{id}/image` — requires an active session and streams the original image with a private, no-store cache policy. Inspectors receive their own photos only; administrators can retrieve any photo. A missing photo and an inspector's photo belonging to another user both return `404`. The route does not return the filesystem path or expose a public static URL. Unauthenticated requests receive `401`.

The upload directory is created recursively with private directory permissions; files are created with owner-only permissions. Configure a persistent local directory outside `frontend/public`. Upload `POST` requires a same-origin `Origin`, as do authentication and administrator mutations. The current schema already includes all fields needed for photo records; Stage 3 adds no database migration.

## Rate-limit and integration-test notes

The MVP limiter keeps fixed-window counters in process memory: five attempts per normalized email and 30 per IP per 15 minutes. A successful login clears that account's counter. Limits are not shared across instances and reset when a process restarts. The IP is taken from the first `X-Forwarded-For` value, then `X-Real-IP`; deployments must use a trusted proxy that overwrites forwarded host, protocol, and IP headers. Use a shared rate-limit store for multi-instance production.

HTTP integration tests are opt-in. With a fresh isolated, migrated PostgreSQL/PostGIS test database with no active administrators and a running frontend pointed at it, run `AUTH_TEST_BASE_URL=http://127.0.0.1:3000 PHOTO_TEST_BASE_URL=http://127.0.0.1:3000 npm test -- --test-concurrency=1` from `frontend/`. Run the suites serially because authentication integration setup requires no existing active admins. The suites provision temporary accounts and photos and clean them afterward.

Report and maintenance-ticket APIs remain unimplemented.

## AI-service scaffold

`ai-service/app/main.py` exposes one process health endpoint:

- `GET /health` — returns `{"status":"ok","service":"ai-service"}` when the FastAPI process is serving requests.

Run it from `ai-service/` with the virtual environment active:

```sh
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

FastAPI's generated OpenAPI documentation describes this health endpoint at `/docs`; there are no detection, upload, or database endpoints in the AI service.
