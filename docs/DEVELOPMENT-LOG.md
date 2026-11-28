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
