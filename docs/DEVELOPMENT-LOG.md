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

- Public registration, password reset/change, login rate limiting, audit log, MFA, and session-management UI.
- Photo uploads, GPS extraction, AI inference, pothole detection, maintenance workflows, analytics, or notifications.
- Database-backed end-to-end authentication/API tests in this repository; integration scenarios require a provisioned PostgreSQL/PostGIS database.
