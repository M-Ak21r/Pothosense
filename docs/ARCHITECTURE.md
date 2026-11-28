# Architecture

## Current components

- `frontend/` is the Next.js App Router project and owns the Prisma schema, migrations, authentication, role-protected pages, and user-management APIs.
- `ai-service/` is an independent FastAPI process. Its only route is `/health`; there is no inference or database integration.
- PostgreSQL with PostGIS is the shared persistence target. A local PostGIS container is defined in `compose.yaml`.
- The frontend stores original uploaded images in a configurable local `UPLOAD_DIRECTORY` outside `frontend/public`, extracts EXIF GPS, and serves files only through an authorization-checked image route.

The frontend and AI service have separate manifests and can be installed and started independently. The frontend implements login, logout, a protected dashboard, administrator user management, and photo upload/retrieval. The AI service remains a standalone health-check scaffold.

## Project map

```text
ai-service/app/                FastAPI scaffold
docs/                           Project and implementation documentation
frontend/app/                   Next.js App Router entry points
frontend/lib/                   Shared frontend helpers
frontend/components/            Authenticated pages and upload interface
frontend/prisma/schema.prisma   Relational schema and PostGIS field declaration
frontend/prisma/migrations/     Versioned PostgreSQL migrations
frontend/data (configured)      Private local photo storage; outside public assets
compose.yaml                    Local PostGIS-enabled database
```

## Persistence and geography

Relational fields are modeled with Prisma. A PostGIS `geography(Point, 4326)` column is kept as an unsupported Prisma field because Prisma does not expose spatial operations as a portable typed field. The initial SQL migration creates the extension, spatial column, a trigger to keep it synchronized with nullable latitude/longitude, and a GiST index. Future spatial reads/writes should use parameterized raw SQL and preserve longitude/latitude ordering.

See [DATABASE.md](DATABASE.md) for model and migration details.

## Authentication and authorization

The Next.js application handles authentication using App Router Route Handlers and server-side Prisma lookups; no external identity provider or auth framework is configured. Passwords are hashed with bcryptjs (12 rounds). A successful login creates a cryptographically random opaque token, stores only its SHA-256 hash in the `Session` table, and sends the raw token only in an HTTP-only `pothosense_session` cookie. The cookie uses `SameSite=Lax`, `Path=/`, and `Secure` in production. Its fixed lifetime is seven days; sessions are not renewed by activity.

Protected server-rendered pages use the shared `requireUser` and `requireRole` helpers. APIs use `requireApiUser`, independently checking the session and role. Session lookup also checks expiry and the current `User.isActive` value. Changing a user's role or active status deletes all of that user's sessions; concurrent requests that already passed authorization may finish. Admin APIs prevent an administrator from removing their own access and prevent demoting or deactivating the last active administrator. Administrators may use inspector-level areas; inspectors cannot access administrator APIs or pages.

There is no public registration. The `db:seed:admin` command provisions the first administrator from environment variables, under a PostgreSQL advisory lock, and refuses provisioning once any administrator exists. See [API.md](API.md) for routes and [USER-GUIDE.md](USER-GUIDE.md) for access setup.

## Photo upload and private storage

The authenticated `/upload` page allows inspectors and administrators to select or drop JPEG/PNG files, preview them, observe per-file upload progress, and retry failures. Each request accepts at most 10 files. Each file defaults to a 10 MiB limit configured with `MAX_UPLOAD_FILE_SIZE_BYTES`; the configured value must be a positive safe integer. The browser's file extension and MIME value are independently checked against the actual signature; `sharp` fully decodes the image and rejects malformed files and images above 40 megapixels.

Uploads are stored under `UPLOAD_DIRECTORY`, defaulting to `../data/uploads` resolved from the frontend process working directory. Configure an absolute path or a relative path from that working directory; keep it outside `frontend/public`, persistent, and private. The server creates the directory with owner-only permissions and writes originals to random UUID filenames with mode `0600`; only the random relative filename is stored in `Photo.filePath`. On a database write failure, the stored file is deleted. This is local filesystem storage and is not shared across instances; horizontally scaled production needs shared private storage or node affinity.

`exifr` reads GPS references and degrees/minutes/seconds, then validates latitude/longitude ranges. GPS horizontal positioning error is saved when present. Missing, invalid, or unreadable metadata does not block the valid image upload and yields null GPS columns. The original image bytes are unchanged. `GET /api/photos/{id}/image` streams the file after checking the active user's ownership; administrators can retrieve all photos, while inspectors can retrieve their own only. Files are not served from a public static URL. No AI processing is triggered and uploads remain `PENDING`.

## Architectural limits

Login requests use an in-memory fixed-window limiter: five attempts per normalized email and 30 per client IP per 15 minutes. Counters are process-local, reset on restart, and do not coordinate across application instances; production horizontal scaling requires a shared store. Origin validation rejects absent/mismatched origins and uses trusted forwarded host/protocol values where present. Client IP resolution trusts the first `X-Forwarded-For` value or `X-Real-IP`, so the deployment proxy must overwrite client-supplied forwarding headers.

This is a local-development foundation, not a deployed system. The database container uses a persistent local volume and is not production hardening. Password reset/change, audit logging, session-management UI, and multi-factor authentication are not implemented. The AI process does not load a model, access photos, or communicate with the web application. There is no AI inference, report management, manual map placement, video support, or upload queue infrastructure.
