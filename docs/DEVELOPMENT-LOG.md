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

## Stage 5: paginated reports and administrator review

Implemented:

- Added the server-paginated `/reports` dashboard with report-ID search, severity/review/processing filters, upload-date bounds, ownership-scoped summaries, loading/error/empty states, and a report-details route.
- Added authenticated report-list/detail APIs with database-enforced inspector ownership and administrator-wide visibility. Original images are served by a private endpoint that verifies ownership and checks the stored path remains inside `UPLOAD_DIRECTORY`.
- Persisted source image width/height from the validated AI response. The details page overlays every detection with an SVG using the source dimensions, lists confidence and AI/verified severity, and offers an OpenStreetMap preview only for valid EXIF GPS coordinates.
- Added administrator approve/reject actions, required verified severity for approvals, optional bounded notes, session-derived reviewer identity, and transactional append-only review history. AI severity/confidence remain unchanged, and rejected detections are retained.
- Added Stage 5 schema changes and the forward-only `20261129160000_report_review` migration. It adds nullable image/review fields and a review-history table without changing existing AI data. No new environment variables or dependencies were added.
- Added report helper tests and extended the opt-in HTTP integration suite with report ownership, pagination/filtering, unauthorized access, review authorization, reviewer identity, AI-value preservation, and audit-history cases. Updated all Stage 5 user/API/database/architecture documentation.

Verification run on 2026-11-29:

- `cd frontend && npm test` — 29 passed, 0 failed; the opt-in HTTP suite is skipped unless configured.
- `AUTH_TEST_BASE_URL=http://127.0.0.1:3000 DATABASE_URL=<isolated-PostGIS-test-url> npm test` — 42 passed, 0 failed, 0 skipped, including HTTP report and review API integration tests.
- `cd frontend && npm run lint` — passed.
- Prisma `validate` and `generate` — passed with Prisma 6.19.3.
- `npm run db:migrate` against an isolated PostGIS database — all four migrations applied. Separately applied the Stage 5 migration to a database seeded with Stage 4 user/photo/report rows; AI severity `MEDIUM`, confidence `0.87`, and `PENDING` review state remained unchanged, while new nullable fields were null.
- `cd frontend && DATABASE_URL=<test-url> npm run build` — passed; Next.js included all report pages and APIs.
- AI-service `pytest -q` — 6 passed using its lightweight test dependencies; Starlette emitted an `httpx` deprecation warning. The real AI model was not loaded or evaluated.

Limitations:

- No browser-level visual test suite exists, so responsive layout and bounding-box alignment are validated by implementation/build rather than automated browser assertions.
- OpenStreetMap previews require an external connection. GPS remains unavailable when the uploaded image contains no valid EXIF coordinates.
- Maintenance tickets, automated ticket creation, and advanced geographic analytics remain out of scope.

## Stage 5 severity filter correction

Implemented:

- The reports severity filter now matches either the unchanged AI `severity` or administrator-set `verifiedSeverity`. The predicate is an `OR` nested in an appended `AND`, preserving any existing Prisma `OR`/`AND` conditions and the ownership, review, processing, date, and report-ID filters.
- Added unit and HTTP integration coverage for AI-severity matches, verified-severity matches, non-matches, combined filters, preserved Prisma logical clauses, and inspector ownership. No schema or unrelated Stage 1–5 behavior changed.

Verification run on 2026-11-30:

- `AUTH_TEST_BASE_URL=http://127.0.0.1:3000 DATABASE_URL=<isolated-PostGIS-test-url> npm test` — 47 passed, 0 failed, 0 skipped, including a live Prisma-backed severity-filter and inspector-ownership check.
- `cd frontend && npm run lint` — passed.
- Prisma 6.19.3 `validate` — passed.
- `cd frontend && DATABASE_URL=<test-url> npm run build` — passed. Next.js emitted non-fatal `fs`/`zlib` notices while collecting page data.

## Stage 6: maintenance ticket management

Implemented:

- Reused the existing `MaintenanceTeam`, `MaintenanceTicket`, and `TicketUpdate` models. Added a forward-only migration for team contact/active fields, creator/assigner and assignment metadata, ticket notes, lifecycle/priority enums, and old/new status/team/priority history snapshots. Preserved the unique ticket-per-report index and existing AI/review data.
- Added authenticated paginated ticket APIs with status, priority, team, and date filters; report-owner scoping for inspectors; administrator-only creation/edit/assignment/status routes; and administrator team list/create/edit/activation APIs.
- Ticket creation locks and verifies an approved report in a transaction; concurrent duplicates are rejected by the existing database unique constraint. Assignment locks and verifies an active team. Status transitions are checked server-side, and each creation, assignment, status, priority, or notes change appends its actor-derived history row in the same transaction.
- Added the ticket list and details pages, private linked-image/detection and GPS/map displays, ticket history, administrator controls, read-only inspector views, and maintenance-team management. Added dashboard navigation and updated API, database, architecture, user-guide, and README documentation.
- Added focused unit tests and expanded the opt-in PostgreSQL/PostGIS HTTP integration suite for approved/pending/rejected creation, concurrent duplicates, role and ownership enforcement, inactive teams, lifecycle validation, history actor/assignment/status data, and filters/pagination.

Verification run on 2026-11-30:

- `cd frontend && npm test` — 45 passed; the opt-in HTTP integration suite was not enabled in this run.
- `cd frontend && DATABASE_URL=<isolated-PostGIS-test-url> AUTH_TEST_BASE_URL=http://127.0.0.1:3000 npm test` — 65 passed, 0 failed, 0 skipped, including Stage 1–5 frontend tests and live Prisma-backed API integration tests against a temporary isolated PostGIS database.
- `cd frontend && npm run lint` — passed.
- `cd frontend && DATABASE_URL=<isolated-PostGIS-test-url> npm run db:migrate` — applied the five checked-in migrations to the isolated database; a subsequent deploy reported no pending migrations.
- `cd frontend && DATABASE_URL=<isolated-PostGIS-test-url> npx prisma validate` and `npx prisma generate` — passed with Prisma 6.19.3.
- `cd frontend && DATABASE_URL=<isolated-PostGIS-test-url> npm run build` — passed. Next.js emitted non-fatal `Couldn't load fs` and `Couldn't load zlib` notices while collecting page data.

Known limitations:

- No browser-level visual or accessibility automation exists; page presentation is covered by lint/build and the ticket APIs by unit/integration tests.
- Maintenance teams have no separate login, dispatch/notification integration, or automated ticket creation. Inspectors can read tickets for their reports but cannot change them.
- The AI-service Python test suite was not run for this frontend-only stage.

## Stage 6 follow-up: restrict maintenance-team directory

Implemented:

- Restricted `GET /api/maintenance/teams` to administrators with `requireApiUser("ADMIN")`; team contact information is no longer returned to inspectors.
- Kept inspector ticket detail reads working from the team data included in each authorized ticket response. Inspector ticket pages no longer fetch the administrator-only directory; their team filter options come from their own visible ticket results.
- Added integration coverage proving admins can list the directory, inspectors receive `403`, and inspectors still see an assigned team's name in their own ticket details. Ticket creation, assignment, status, history, and report-review behavior were not changed.

Verification run on 2026-11-30:

- `cd frontend && npm test` — 45 passed; the opt-in HTTP integration suite was disabled.
- `cd frontend && DATABASE_URL=<isolated-PostGIS-test-url> AUTH_TEST_BASE_URL=http://127.0.0.1:3000 npm test` — 66 passed, 0 failed, 0 skipped, including the new directory authorization and inspector ticket-detail assertions.
- `cd frontend && npm run lint` — passed.
- `cd frontend && DATABASE_URL=<isolated-PostGIS-test-url> npm run build` — passed; Next.js emitted non-fatal `Couldn't load fs` and `Couldn't load zlib` notices during page-data collection.

## Stage 7: GIS monitoring map

Implemented:

- Added the authenticated `/map` page and dashboard navigation using dynamically loaded, client-only Leaflet with OpenStreetMap tiles and marker clustering. Severity colors follow effective severity: green `LOW`, yellow `MEDIUM`, orange `HIGH`, and red `CRITICAL`.
- Added `GET /api/map` with server-derived session authorization, administrator-wide visibility, and inspector report-photo ownership scope. The endpoint rejects invalid/duplicate query parameters, excludes null/out-of-range coordinates in Prisma, selects only map fields, and returns bounded pages of up to 500 records. Marker image URLs point to the existing authenticated private-image route; storage paths are never returned.
- Added marker popups with report thumbnail, AI/verified severity, review status, confidence, coordinates, ticket status, and authorized report/ticket detail links.
- Added combined client-side severity, review, and maintenance filters; effective-severity precedence; reset controls; loading/error/empty states; GPS-scoped totals and counts; and responsive summary/legend layouts. Clustering uses `react-leaflet-cluster` for larger result sets.
- Added `HIGH` to the `Severity` enum with a forward-only migration and enabled it in review and report filters. The current AI box-area heuristic still emits only `LOW`, `MEDIUM`, or `CRITICAL`; `HIGH` is available for verified severity.
- Updated `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, and `docs/USER-GUIDE.md`. Added `frontend/lib/map-data.js` tests and live map API authorization/privacy coverage in `frontend/tests/auth.integration.test.js`.

Verification:

- `cd frontend && npm test` — 50 passed, 0 failed.
- Against an isolated temporary PostGIS database and running frontend, `DATABASE_URL=... AUTH_TEST_BASE_URL=http://127.0.0.1:3001 npm test` — 72 passed, 0 failed, 0 skipped, including unauthenticated access, admin/inspector scope, missing GPS exclusion, pagination, and response-field privacy.
- `cd frontend && npm run lint` — passed.
- Prisma 6.19.3 `validate` and `generate` — passed; all six migrations, including the Stage 7 severity migration, applied successfully to the temporary database.
- `cd frontend && DATABASE_URL=... npm run build` — passed and included `/map` and `/api/map`. Next.js emitted the existing non-fatal `Couldn't load fs` and `Couldn't load zlib` notices.
- Manual browser validation confirmed marker rendering, popup content and private image URL, report/ticket navigation, combined HIGH + APPROVED + IN_PROGRESS filtering, the no-GPS empty state, and a 390px mobile layout without horizontal overflow. OpenStreetMap tile requests were blocked by the browser harness, so live tile imagery was not visually verified.

Limitations:

- The map client requests bounded pages of all GPS-tagged reports in the user's scope so it can show complete totals and fit all markers; very large municipalities may benefit from future viewport-based loading.
- The repository has no automated browser-test framework. Map UI interaction and mobile layout were manually checked; UI-level browser tests remain deferred. OpenStreetMap tiles require network access.
