# Architecture

## Current components

- `frontend/` is the Next.js App Router project and owns the Prisma schema, migrations, authentication, role-protected pages, and user-management APIs.
- `ai-service/` is an independent FastAPI process. Its only route is `/health`; there is no inference or database integration.
- PostgreSQL with PostGIS is the shared persistence target. A local PostGIS container is defined in `compose.yaml`.
- Photo storage is represented by a configurable `UPLOAD_DIRECTORY` outside `frontend/public`. There is no storage implementation yet.

The frontend and AI service have separate manifests and can be installed and started independently. The frontend implements login, logout, a protected dashboard, and administrator user management. Photo uploads and service-to-service APIs are not implemented.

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

Protected server-rendered pages use the shared `requireUser` and `requireRole` helpers. APIs use `requireApiUser`, independently checking the session and role. Session lookup also checks expiry and the current `User.isActive` value. Changing a user's role or active status deletes all of that user's sessions; concurrent requests that already passed authorization may finish. Admin APIs prevent an administrator from removing their own access and prevent demoting or deactivating the last active administrator. Administrators may use inspector-level areas; inspectors cannot access administrator APIs or pages.

There is no public registration. The `db:seed:admin` command provisions the first administrator from environment variables, under a PostgreSQL advisory lock, and refuses provisioning once any administrator exists. See [API.md](API.md) for routes and [USER-GUIDE.md](USER-GUIDE.md) for access setup.

## Architectural limits

Login requests use an in-memory fixed-window limiter: five attempts per normalized email and 30 per client IP per 15 minutes. Counters are process-local, reset on restart, and do not coordinate across application instances; production horizontal scaling requires a shared store. Origin validation rejects absent/mismatched origins and uses trusted forwarded host/protocol values where present. Client IP resolution trusts the first `X-Forwarded-For` value or `X-Real-IP`, so the deployment proxy must overwrite client-supplied forwarding headers.

This is a local-development foundation, not a deployed system. The database container uses a persistent local volume and is not production hardening. Password reset/change, audit logging, session-management UI, and multi-factor authentication are not implemented. The AI process does not load a model, access photos, or communicate with the web application.
