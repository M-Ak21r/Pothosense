# Development log

## Foundation stage

Implemented:

- Independent Next.js and FastAPI project scaffolds and their dependency manifests.
- Local PostGIS container configuration and environment-variable templates.
- Prisma schema for users, photos, pothole reports, maintenance teams, maintenance tickets, and ticket updates.
- PostGIS geography storage synchronized from photo coordinates and indexed with GiST.
- Setup, architecture, database, API-surface, model-status, and user-guide documentation.

Not implemented:

- Authentication, application UI, image upload/storage operations, YOLOv8 inference, report review, ticket management, and production deployment.
- Applying migrations against a provisioned database or running an automated test suite.

The shadcn/ui command-line initializer could not retrieve its remote preset in the implementation sandbox. Its local project configuration was added without generating UI components.

## Stage 2: authentication and user roles

Implemented:

- Added `User.isActive`, a database-backed `Session` model, and a forward-only migration. The existing six Stage 1 models and PostGIS migration remain intact.
- Added bcryptjs password hashing, generic email/password login errors, opaque random session tokens stored only as SHA-256 hashes, HTTP-only SameSite=Lax cookies, seven-day expiration, and logout invalidation.
- Added server-side page guards and reusable API authorization helpers for active user and admin access.
- Added administrator user listing, creation, role changes, and deactivate/reactivate APIs and UI. Account changes revoke the affected user's sessions; the last active administrator and the current administrator are protected from lockout.
- Added environment-based, advisory-lock-protected initial administrator provisioning with no public provisioning endpoint.
- Added focused automated tests for credential validation and password hashing; updated setup, API, database, architecture, and user documentation.

Not implemented:

- Public registration, password reset/change, shared/distributed rate limiting, audit log, MFA, and session-management UI.
- Photo uploads, GPS extraction, AI inference, pothole detection, maintenance workflows, analytics, or notifications.
- Integration tests require an isolated PostgreSQL/PostGIS test database and a running frontend.

## Stage 2 follow-up: request hardening and integration tests

Implemented:

- Origin validation now fails closed when `Origin` is missing or differs from the request application's origin. The shared check is used for login, logout, and both administrator mutation routes; authorization guards remain in place.
- Added fixed-window login throttling (five attempts per normalized email and 30 per IP per 15 minutes) with generic HTTP 429 responses and `Retry-After`.
- Added unit tests for origin validation and rate-limit windows, plus opt-in HTTP integration tests for administrator/inspector login, generic invalid/inactive credential errors, authorization, deactivation/session invalidation, logout, concurrent last-admin protection, and rate limiting.

Limitations:

- In-memory rate-limit buckets are local to one process and reset on restart. Multi-instance deployments need a shared store, and the trusted reverse proxy must overwrite forwarded host, protocol, and IP headers.
- The account-level bucket can temporarily block a legitimate user if repeated attempts target their email. Password reset/change, audit logging, MFA, and shared/distributed rate limiting remain unimplemented.
- HTTP integration tests require an isolated migrated PostgreSQL/PostGIS test database with no active admins, plus a running frontend. They are skipped unless `AUTH_TEST_BASE_URL` is set.

Verification run on 2026-11-28:

- `npx prisma validate` — passed.
- `npm run db:migrate` — applied both checked-in migrations to an isolated PostGIS test database; a subsequent run reported no pending migrations.
- `npm run db:generate` — passed.
- `DATABASE_URL=<isolated-test-db> AUTH_TEST_BASE_URL=http://127.0.0.1:3000 npm test` — 17 passed, 0 failed, 0 skipped. The suite covered credential validation, origin checks, account/IP windows, HTTP 429, admin/inspector login and authorization, inactive-account rejection, session revocation, logout, and concurrent last-admin protection.
- `npm run lint` and `npx tsc --noEmit` — passed.
- `DATABASE_URL=<isolated-test-db> npm run build` — passed; Next.js compiled and generated all routes.

## Stage 4: photo pothole detection

Implemented:

- Added private, authenticated JPEG/PNG/WebP photo uploads (10 MB maximum), uploader-scoped photo listing, atomic processing claims, and a JavaScript/JSX photo workflow page with retry.
- Bounded multipart request bodies during stream reads (including absent/misreported content lengths), canceling oversized streams before form parsing. Added EXIF GPS coordinate/GPSDOP extraction; missing or invalid metadata remains null and the uploaded source bytes are preserved.
- Made AI URL/token configuration mandatory for server-side inference and return a clear `AI_SERVICE_CONFIGURATION` response without leaking configuration values.
- Added focused tests for body-size enforcement/cancellation, image signatures, EXIF GPS presence/absence/invalid coordinates, and missing AI service configuration.
- Converted all frontend application, component, library, test, and configuration sources to JavaScript/JSX and removed TypeScript configuration/dependencies.
- The upload-path configuration rejects directories inside `frontend/public`; stored files use generated names and restrictive file/directory permissions.
- Added server-only FastAPI integration using `AI_SERVICE_URL` and a bearer `AI_SERVICE_TOKEN`. Original image files stay outside `frontend/public`; the AI service has no database integration.
- Added FastAPI `/detect` with image validation, YOLO pothole-class filtering, pixel-coordinate boxes, confidence, count, dimensions, and checkpoint version metadata.
- Selected the Apache-2.0 model-card checkpoint `vinothvikas1987/pothole-detection-yolov8`; verify its published SHA-256 before loading. See [AI-MODEL.md](AI-MODEL.md) for dependency licensing and publisher-provided model claims.
- Persisted `PENDING`, `PROCESSING`, `COMPLETED`, and `FAILED` photo states; inference failures preserve originals and can be retried. Each detection becomes a report, and successful zero-detection responses complete without reports.
- Added provisional box-area severity labels with explicit authorized-review requirements and a migration adding safe failure/model-version fields.
- Added mocked Next.js processing tests and FastAPI endpoint tests using a generated road-like image fixture.

Limitations:

- The real checkpoint was not loaded or evaluated. The full Ultralytics/PyTorch installation exceeded the available disk during dependency installation; the API tests ran with the lightweight FastAPI/Pillow/test dependencies and a stub detector. No labeled representative local-road evaluation was available, so this project reports no measured precision, recall, mAP, or real-image pass rate.
- The road-like fixture is synthetic and validates API behavior only; it is not an evaluation dataset. Model card metrics are publisher-reported and were not reproduced.
- Ultralytics/PyTorch has substantial CPU/GPU runtime requirements. The model's daytime/fair-weather training scope and cross-region performance remain limitations. The severity estimate is unvalidated and must not drive maintenance action without authorized review.
- Photo storage is local disk and stale `PROCESSING` rows are not automatically recovered; shared object storage/worker scheduling are future deployment needs.

Verification run on 2026-11-29:

- `cd frontend && npm test` — 12 passed; the opt-in PostgreSQL authentication integration suite was not enabled.
- `cd frontend && npm run lint` — passed.
- `cd frontend && DATABASE_URL=postgresql://pothosense@localhost:5432/pothosense?schema=public npx prisma validate` — passed.
- `cd frontend && DATABASE_URL=postgresql://pothosense@localhost:5432/pothosense?schema=public npx prisma generate` — passed.
- `cd frontend && DATABASE_URL=postgresql://pothosense@localhost:5432/pothosense?schema=public npm run build` — passed; Next.js compiled and included `/api/photos`, `/api/photos/[id]/process`, and `/photos`.
- `cd ai-service && .venv/bin/python -m pytest -q` — 6 passed (FastAPI `TestClient` emitted a Starlette/httpx deprecation warning).
- Full `python -m pip install -r requirements.txt` — not completed; PyTorch/CUDA dependency installation exhausted available disk space. The real model inference path remains unverified.

## Stage 4 correction: bounded uploads, GPS metadata, JavaScript-only frontend

Implemented:

- Enforced a 10 MiB + 64 KiB streaming multipart request limit before `formData()` parsing. The stream is cancelled when the declared size exceeds the limit or actual streamed bytes exceed it; checks still apply with missing or inaccurate `Content-Length`. The per-image cap remains 10 MiB.
- Restored EXIF GPS extraction for valid latitude/longitude and GPSDOP accuracy. Missing/invalid coordinates remain null; GPSDOP outside the database decimal range is null. The exact uploaded image bytes are persisted unchanged.
- Made both `AI_SERVICE_URL` and `AI_SERVICE_TOKEN` required before processing; missing configuration returns a clear `503` without exposing either value or changing the photo's pending status.
- Converted all frontend `.ts`/`.tsx` sources, tests, and config to JavaScript/JSX; replaced `tsconfig.json` with `jsconfig.json`, removed direct TypeScript tooling/type dependencies, and updated the test command.

Verification:

- `cd frontend && npm ci` — passed.
- `cd frontend && npm test` — 22 passed; the opt-in PostgreSQL auth integration suite remains skipped unless `AUTH_TEST_BASE_URL` is set.
- `cd frontend && npm run lint` — passed.
- `cd frontend && DATABASE_URL=postgresql://pothosense@localhost:5432/pothosense?schema=public npx prisma validate` — passed.
- `cd frontend && DATABASE_URL=postgresql://pothosense@localhost:5432/pothosense?schema=public npx prisma generate` — passed.
- `cd frontend && DATABASE_URL=postgresql://pothosense@localhost:5432/pothosense?schema=public npm run build` — passed.
- `cd ai-service && .venv/bin/python -m pytest -q` — 6 passed (Starlette/httpx deprecation warning).
- `find . -path './.git' -prune -o -path './frontend/node_modules' -prune -o -path './frontend/.next' -prune -o -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.mts' -o -name '*.cts' \) -print` — no files found.

The model was not loaded or evaluated on representative real road photos; no model accuracy metrics are claimed.
