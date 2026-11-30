# Architecture

## Current components

- `frontend/` is the Next.js App Router project and owns the Prisma schema, migrations, authentication, role-protected pages, user-management APIs, photo uploads, processing state, report review, and maintenance tickets.
- `ai-service/` is an independent FastAPI process. It exposes `/health` and `POST /detect`, loads a checksum-verified pothole-trained model, and does not connect to the database or Prisma.
- PostgreSQL with PostGIS is the shared persistence target. A local PostGIS container is defined in `compose.yaml`.
- Original photos are stored in the configured `UPLOAD_DIRECTORY` outside `frontend/public`. Only the Next.js server reads those files and sends them to the AI service.

The frontend and AI service have separate manifests and can be installed and started independently. The frontend application, components, libraries, tests, and configuration use JavaScript/JSX; `jsconfig.json` provides the `@/` import alias.

## Photo processing flow

1. An active authenticated user uploads a JPEG, PNG, or WebP (10 MiB maximum) to `POST /api/photos`. The API first streams and bounds the multipart request to 10 MiB + 64 KiB, independent of `Content-Length`, and cancels oversized streams before form parsing. It validates the image signature, extracts valid EXIF GPS coordinates/GPSDOP when present, saves null location values for missing or invalid metadata, preserves the original bytes, writes a generated UUID filename with restrictive permissions outside the public web root, and creates a `Photo` row in `PENDING`.
2. The browser asks `POST /api/photos/{id}/process` to process the new photo. The Next.js server authorizes the photo owner, atomically claims it as `PROCESSING`, reads the private file and sends multipart image bytes to `AI_SERVICE_URL` with a 60-second timeout and `AI_SERVICE_TOKEN` bearer credential. Both are used only server-side.
3. FastAPI validates the image, invokes the configured YOLO model, filters output to pothole detections, and returns boxes, confidences, count, dimensions, and model/version metadata. It has no database credentials or private upload path.
4. The Next.js server writes one `PotholeReport` per detection, stores the model/checkpoint version, and marks the photo `COMPLETED`. A successful inference with zero detections is also `COMPLETED`.
5. Inference failures store a user-safe explanation and transition the row to `FAILED`; the private original remains in storage. The owner can retry a `FAILED` photo, and transactionally replaced reports prevent duplicate detections on repeated processing.
6. Successful inference stores the original image dimensions with the photo. The `/reports` UI retrieves reports through paginated, role-scoped queries; the original image is served only through an authenticated endpoint that checks report ownership and private storage location.
7. Administrators review individual detections. Review status, verified severity, reviewer, timestamp, and notes are stored separately from AI severity/confidence. Every review action creates a `PotholeReviewHistory` row in the same database transaction. Inspectors can read reports tied to their uploads but cannot access review mutations.
8. Administrators create a unique maintenance ticket only from an approved report. A report-row lock serializes approval checks with ticket creation, while the database unique index on `reportId` rejects duplicates. Tickets can be assigned to active teams and follow validated server-side status transitions. Each creation, assignment, status, priority, or notes change appends a `TicketUpdate` in the same transaction. Ticket lists/details apply inspector report ownership in Prisma; inspectors have read-only access.

An upload remains `PENDING` until the browser invokes the processing endpoint. Stale `PROCESSING` jobs are not automatically recovered; a later worker/queue stage is out of scope.

## Severity

Each detection receives provisional severity from bounding-box area as a share of the image: below 1% is `LOW`, 1% to below 5% is `MEDIUM`, and at least 5% is `CRITICAL`. `HIGH` is supported for reviewed/verified severity; the current AI heuristic does not assign it. Framing, perspective, and occlusion make this estimate approximate. An administrator may approve/reject a detection and record verified severity without changing AI severity or confidence. Review changes append audit history. No accuracy has been validated.

Bounding boxes are rendered in an SVG whose viewBox matches the stored source image dimensions, so overlays scale with the unmodified image. Valid EXIF coordinates can be previewed in OpenStreetMap; unavailable GPS remains explicitly unavailable and no location is inferred.

## Project map

```text
ai-service/app/                FastAPI scaffold
docs/                           Project and implementation documentation
frontend/app/                   Next.js App Router entry points
frontend/lib/                   Shared frontend helpers
frontend/prisma/schema.prisma   Relational schema and PostGIS field declaration
frontend/prisma/migrations/     Versioned PostgreSQL migrations
compose.yaml                    Local PostGIS-enabled database
```

## Persistence and geography

Relational fields are modeled with Prisma. A PostGIS `geography(Point, 4326)` column is kept as an unsupported Prisma field because Prisma does not expose spatial operations as a portable typed field. The initial SQL migration creates the extension, spatial column, a trigger to keep it synchronized with nullable latitude/longitude, and a GiST index. Future spatial reads/writes should use parameterized raw SQL and preserve longitude/latitude ordering.

See [DATABASE.md](DATABASE.md) for model and migration details.

## Authentication and authorization

The Next.js application handles authentication using App Router Route Handlers and server-side Prisma lookups; no external identity provider or auth framework is configured. Passwords are hashed with bcryptjs (12 rounds). A successful login creates a cryptographically random opaque token, stores only its SHA-256 hash in the `Session` table, and sends the raw token only in an HTTP-only `pothosense_session` cookie. The cookie uses `SameSite=Lax`, `Path=/`, and `Secure` in production. Its fixed lifetime is seven days; sessions are not renewed by activity.

Protected server-rendered pages use the shared `requireUser` and `requireRole` helpers. APIs use `requireApiUser`, independently checking the session and role. Session lookup also checks expiry and the current `User.isActive` value. Changing a user's role or active status deletes all of that user's sessions; concurrent requests that already passed authorization may finish. Admin APIs prevent an administrator from removing their own access and prevent demoting or deactivating the last active administrator. Administrators may use inspector-level areas; inspectors cannot access administrator APIs or pages. Report list/detail/image queries apply ownership in the database; the review API independently requires an administrator and a same-origin mutation.

There is no public registration. The `db:seed:admin` command provisions the first administrator from environment variables, under a PostgreSQL advisory lock, and refuses provisioning once any administrator exists. See [API.md](API.md) for routes and [USER-GUIDE.md](USER-GUIDE.md) for access setup.

## Architectural limits

Login requests use an in-memory fixed-window limiter: five attempts per normalized email and 30 per client IP per 15 minutes. Counters are process-local, reset on restart, and do not coordinate across application instances; production horizontal scaling requires a shared store. Origin validation rejects absent/mismatched origins and uses trusted forwarded host/protocol values where present. Client IP resolution trusts the first `X-Forwarded-For` value or `X-Real-IP`, so the deployment proxy must overwrite client-supplied forwarding headers.

This is a local-development foundation, not a deployed system. The database container uses a persistent local volume and is not production hardening. Password reset/change, session-management UI, multi-factor authentication, distributed jobs, and advanced geographic analytics are not implemented. OpenStreetMap provides an external report-level map preview only. The current disk storage is local to the Next.js host and requires a shared durable storage strategy for horizontal scaling. Inference uses a third-party checkpoint; consult [AI-MODEL.md](AI-MODEL.md) for provenance, licensing, evaluation, and limitations.
