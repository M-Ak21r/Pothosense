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
- `npm run lint` — passed.
- `DATABASE_URL=<isolated-test-db> npm run build` — passed; Next.js compiled and generated all routes.

## Stage 3: photo upload and GPS extraction

Implemented:

- Added the authenticated `/upload` page for inspectors and administrators with file selection, drag-and-drop, previews, per-file progress, success/failure messages, and retry. The client limits a batch to 10 files and runs no more than two uploads at once.
- Added `POST /api/photos` with same-origin protection, per-file extension/MIME/signature checks, full `sharp` image decoding, a 40-megapixel ceiling, and the configurable `MAX_UPLOAD_FILE_SIZE_BYTES` limit (default 10 MiB).
- Stored original image bytes under randomized UUID filenames in the configured private `UPLOAD_DIRECTORY` outside `frontend/public`; files use mode `0600`, created directories use mode `0700`, and only the managed relative filename is stored in PostgreSQL.
- Added `exifr` GPS parsing with coordinate and accuracy bounds. Missing or invalid GPS remains nullable and does not prevent a valid upload. New photo records use the existing `PENDING` processing status and PostGIS trigger behavior.
- Added `GET /api/photos/{id}/image`, which streams private images after checking ownership; inspectors can retrieve their own images and administrators can retrieve all images. Failed database writes remove their saved files.
- Added unit and opt-in HTTP integration tests for JPEG/PNG uploads, multi-file batches, malformed/oversized inputs, EXIF GPS and missing/invalid GPS, authentication, origin checks, role access, private image retrieval, cleanup after database errors, and unsafe filenames/storage paths.
- Updated the README, API, architecture, database, and user documentation. No Prisma schema change or new migration was needed because the existing `Photo` model already contains the required fields.

Configuration and limitations:

- `UPLOAD_DIRECTORY` defaults to `../data/uploads` resolved from the frontend working directory. Configure a persistent private local directory outside `frontend/public`; this storage is not shared across instances.
- `MAX_UPLOAD_FILE_SIZE_BYTES` defaults to `10485760` (10 MiB) and must be a positive safe integer. Each request accepts at most 10 files; decoded images are limited to 40 megapixels.
- AI inference, report management, manual map placement, video support, and queue infrastructure remain out of scope. Uploaded images remain `PENDING`.

Verification run on 2026-11-28:

- `npx prisma validate` — passed.
- `npm run db:generate` — passed.
- `DATABASE_URL=postgresql://pothosense@localhost:5433/pothosense?schema=public npm run db:migrate` — applied both existing migrations to an isolated PostGIS test database; a subsequent run reported no pending migrations. No Stage 3 migration was required.
- `npm test` — 12 passed, 0 failed; the two opt-in HTTP integration suites were skipped because their URL variables were not set.
- `DATABASE_URL=postgresql://pothosense@localhost:5433/pothosense?schema=public UPLOAD_DIRECTORY=/tmp/pothosense-stage3-uploads AUTH_TEST_BASE_URL=http://127.0.0.1:3013 PHOTO_TEST_BASE_URL=http://127.0.0.1:3013 npm test -- --test-concurrency=1` — 27 passed, 0 failed, 0 skipped against the running production frontend and isolated PostGIS database.
- `npm run lint` — passed.
- `DATABASE_URL=postgresql://pothosense@localhost:5433/pothosense?schema=public UPLOAD_DIRECTORY=/tmp/pothosense-stage3-uploads npm run build` — passed; Next.js compiled and generated all application routes.

## Stage 3 security correction and JavaScript conversion

Implemented:

- Converted all frontend application source, route handlers, components, utilities, and tests from `.ts`/`.tsx` to `.js`/`.jsx`. Removed `tsconfig.json`, `next-env.d.ts`, and direct TypeScript, `tsx`, and `@types/*` dependencies. Updated ESLint and test scripts for JavaScript.
- Hardened `POST /api/photos` to enforce a hard streamed multipart limit before `request.formData()`. The limit is `(per-image limit × 10) + 1048576` bytes. With the default 10 MiB per-image limit, the maximum is `105906176` bytes (101 MiB).
- Preserved authentication, same-origin validation, file count, per-file size, extension/MIME/signature, full image decoding, private storage, database cleanup, and inspector/admin image access behavior.
- Added unit coverage for valid, understated, missing, and invalid `Content-Length` values, plus stream cancellation and overflow rejection.

The request reader checks a numeric `Content-Length` as a fast rejection, then independently reads the `ReadableStream`, accumulates no more than the hard limit, cancels the reader when exceeded, and only reconstructs and parses a bounded multipart body afterward. A missing or inaccurate header cannot bypass the stream limit.

Verification run on 2026-11-28:

- `npm test` — 14 passed, 0 failed; opt-in HTTP suites skipped without their base URL variables.
- Live `DATABASE_URL=postgresql://pothosense@localhost:5433/pothosense?schema=public UPLOAD_DIRECTORY=/tmp/pothosense-js-uploads AUTH_TEST_BASE_URL=http://127.0.0.1:3013 PHOTO_TEST_BASE_URL=http://127.0.0.1:3013 npm test -- --test-concurrency=1` — 29 passed, 0 failed, 0 skipped against the JavaScript production frontend and fresh isolated PostGIS database.
- `npm run db:migrate` — both existing migrations applied successfully to the fresh isolated PostGIS test database.
- `npm run db:generate` — passed.
- `npm run lint` — passed.
- `DATABASE_URL=postgresql://pothosense@localhost:5433/pothosense?schema=public UPLOAD_DIRECTORY=/tmp/pothosense-js-uploads npm run build` — passed; Next.js compiled and generated all application routes.
- No TypeScript source or configuration files remain in `frontend/`; direct TypeScript, `tsx`, and `@types/*` development dependencies were removed, and JavaScript test/ESLint/build configuration is active.

## Stage 3 multipart memory follow-up

`readMultipartRequestBody()` now replays the already-bounded request chunks through a `ReadableStream`, clearing chunk references as the multipart parser consumes them. This avoids allocating and copying into a second contiguous buffer at the request-body maximum. The effective limit was not changed: `(MAX_UPLOAD_FILE_SIZE_BYTES × 10) + 1048576` bytes, or `105906176` bytes (101 MiB) with the default 10 MiB per-image limit.

Added a focused test that uses a deliberately understated `Content-Length` and verifies the source stream's `cancel()` callback fires as soon as the stream exceeds its hard limit. Existing tests continue to cover valid, absent, malformed, understated, and oversized declared lengths.

Verification run on 2026-11-29:

- `npm test` — 15 passed, 0 failed; opt-in HTTP suites skipped without URL variables.
- `npm test -- --test-concurrency=1` with `DATABASE_URL=postgresql://pothosense@127.0.0.1:5433/pothosense?schema=public`, `UPLOAD_DIRECTORY=/tmp/pothosense-multipart-uploads`, and both integration base URLs set to `http://127.0.0.1:3013` — 30 passed, 0 failed, 0 skipped against the production app and isolated PostGIS database.
- `npm run lint` — passed.
- `DATABASE_URL=postgresql://test:test@localhost:5432/test?schema=public UPLOAD_DIRECTORY=/tmp/pothosense-build-uploads npm run build` — passed.
