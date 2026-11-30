# Database

## PostgreSQL and Prisma

The database provider is PostgreSQL. `frontend/prisma/schema.prisma` contains the Stage 1 domain models, authentication `Session` model, `User.isActive` account-state field, Stage 4 photo processing metadata, Stage 5 human-review fields/history, and Stage 6 maintenance-ticket lifecycle/history. Prisma schema configuration reads `DATABASE_URL` from `frontend/.env`; see `frontend/.env.example` for a local template.

Run the local PostGIS-enabled database from the repository root:

```sh
docker compose up -d db
```

The host port binds to `127.0.0.1`; the container uses trust authentication on its private Compose network. This configuration is for local development only and must not be exposed to a network. For any shared or deployed database, use password-protected PostgreSQL authentication and set its URL in `frontend/.env`. Then from `frontend/`:

```sh
cp .env.example .env
npm install
npm run db:generate
npm run db:migrate
```

To create and apply a development migration after editing the Prisma schema:

```sh
npm run db:migrate:dev -- --name describe-change
```

The initial SQL migration enables PostGIS, adds `Photo.location` as `geography(Point, 4326)`, synchronizes it from `longitude` and `latitude` using a database trigger, and creates a GiST index. The authentication migration adds `User.isActive` (default `true`) and the `Session` table with a unique token-hash field, expiry index, and cascading user foreign key. The Stage 4 migration adds nullable `Photo.processingError` and `Photo.modelVersion` columns. A PostGIS-enabled PostgreSQL server is required. On an existing server, the migration role must be allowed to create the extension or an administrator must enable it first.

The Stage 5 `20261129160000_report_review` migration adds nullable source `imageWidth`/`imageHeight` dimensions to `Photo`; nullable `verifiedSeverity`, `reviewedAt`, and `reviewNotes` to `PotholeReport`; and the append-only `PotholeReviewHistory` table. History stores the resulting review status, optional verified severity, notes, reviewer, and timestamp with restrictive foreign keys and report/reviewer timestamp indexes. Existing reports remain `PENDING` with null verified severity/review metadata; previously stored AI severity and confidence are unchanged.

The Stage 6 `20261130053000_maintenance_tickets` migration updates the existing ticket enums (`PENDING` becomes `OPEN`; ticket priority `CRITICAL` becomes `URGENT`, with `HIGH` and `CANCELLED` added as appropriate), and extends the existing team/ticket models. Teams gain contact fields and an active flag. Tickets gain creator/assigner references, notes, and assignment time; ticket updates gain previous/new status, team, and priority snapshots. The existing unique `MaintenanceTicket.reportId` index continues to enforce one ticket per report. AI report severity/confidence and review history are not changed.

The Stage 7 `20261130093000_add_high_severity` migration adds `HIGH` to the existing `Severity` enum between `MEDIUM` and `CRITICAL`. It does not add fields or modify existing AI severity values. The GIS map reads valid coordinates from `Photo` and existing report, review, and ticket relations.

## Entities and relations

- `User`: unique email, bcrypt password hash, role, active state, and creation time; relates to uploaded photos, reviewed reports, ticket updates, created/assigned tickets, and sessions.
- `Session`: UUID, user relation, SHA-256 hash of a random opaque session token, expiry, and creation time. The raw token exists only in the HTTP-only browser cookie and is not stored in the database.
- `Photo`: required uploader, private file path, nullable decimal latitude/longitude/accuracy, optional source image dimensions, processing state, safe processing error, model/checkpoint version, and reports.
- `PotholeReport`: required photo, JSON bounding box, AI confidence/severity, review state, nullable verified severity/reviewer/timestamp/notes, and review-history entries. AI fields are not changed by human review.
- `PotholeReviewHistory`: immutable review-action snapshot with report, status, optional verified severity, administrator, optional notes, and creation timestamp. Updates create new history rows rather than overwriting prior actions.
- `MaintenanceTeam`: team name, optional description/contact email/contact phone, active state, and assigned tickets. Inactive teams cannot be assigned through the server APIs.
- `MaintenanceTicket`: exactly one unique approved report, optional assigned team, `LOW`/`MEDIUM`/`HIGH`/`URGENT` priority, `OPEN`/`ASSIGNED`/`IN_PROGRESS`/`RESOLVED`/`CANCELLED` status, creator/assigner references, notes, and creation/assignment/resolution timestamps.
- `TicketUpdate`: append-only application history with required ticket and authenticated actor, optional previous/new status, team and priority values, notes, and creation time. Ticket changes and their history row are committed in the same transaction.

UUID primary keys and database foreign keys are used throughout. `MaintenanceTicket.reportId` is unique, so the database prevents multiple tickets for a report. Enum defaults set new users to `INSPECTOR`, photos/reports/tickets to their initial statuses. Foreign-key deletions use PostgreSQL/Prisma's restrictive default to avoid silently deleting audit history.

Sessions use `ON DELETE CASCADE` when a user is deleted; current account-management endpoints deactivate rather than delete accounts. Role changes and deactivation/reactivation explicitly delete the account's existing sessions. Expired sessions are rejected when used and their session row is removed.

## Indexes

The schema indexes relation keys and common query dimensions, including photo processing status/time, report review status/severity/time, review history report/reviewer time, ticket team/status/priority/time, and update ticket/time. Email uniqueness and ticket/report uniqueness are enforced by unique indexes. The spatial location index uses GiST and is declared in SQL because Prisma does not represent that PostGIS index configuration.

Latitude and longitude are stored as decimal values (`latitude` scale 6, `longitude` scale 6); GPS accuracy uses scale 2. Photo uploads extract coordinates from valid EXIF GPS metadata. `gpsAccuracy` stores the EXIF GPSDOP dilution-of-precision value when present (dimensionless); absent or invalid coordinates produce null coordinates and accuracy rather than fabricated values. GPSDOP outside the database column's representable range is stored as null. The original image bytes are preserved. A trigger writes a `geography(Point, 4326)` location for rows with both coordinates and clears it when either coordinate is null. Point construction uses longitude as X and latitude as Y. Spatial querying APIs and validation of geographic ranges are not implemented yet.

## Operational notes

- Never put uploaded image bytes in the database; the schema stores only paths.
- `UPLOAD_DIRECTORY` points to private server-side storage; image bytes are not stored in PostgreSQL.
- The Stage 4 migration adds nullable `Photo.processingError` and `Photo.modelVersion`; failures and model provenance are persisted with each photo.
- The checked-in migration must be applied to a real PostGIS database before the schema is available.
- Apply all migrations from `frontend/` with `npm run db:migrate`; use `npm run db:migrate:dev -- --name <name>` to generate/apply a schema migration during development.
- To provision the first admin, configure `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, and `INITIAL_ADMIN_PASSWORD`, then run `npm run db:seed:admin`. The command serializes concurrent provisioning and refuses if any administrator exists.
