# Database

## PostgreSQL and Prisma

The database provider is PostgreSQL. `frontend/prisma/schema.prisma` contains the six Stage 1 domain models, the authentication `Session` model, and the `User.isActive` account-state field. The existing `Photo` model already stores each uploader, managed private file path, nullable GPS coordinates and accuracy, upload time, and processing state, so Stage 3 requires no schema migration. Prisma schema configuration reads `DATABASE_URL` from `frontend/.env`; see `frontend/.env.example` for a local template.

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

The initial SQL migration enables PostGIS, adds `Photo.location` as `geography(Point, 4326)`, synchronizes it from `longitude` and `latitude` using a database trigger, and creates a GiST index. The subsequent authentication migration adds `User.isActive` (default `true`) and the `Session` table with a unique token-hash field, expiry index, and cascading user foreign key. Stage 3 does not change these migrations or the schema. New uploads use the existing `Photo.processingStatus` default (`PENDING`) and nullable GPS fields. A PostGIS-enabled PostgreSQL server is required. On an existing server, the migration role must be allowed to create the extension or an administrator must enable it first.

## Entities and relations

- `User`: unique email, bcrypt password hash, role, active state, and creation time; relates to uploaded photos, reviewed reports, ticket updates, and sessions.
- `Session`: UUID, user relation, SHA-256 hash of a random opaque session token, expiry, and creation time. The raw token exists only in the HTTP-only browser cookie and is not stored in the database.
- `Photo`: required uploader, managed relative path to a private local original, nullable decimal latitude/longitude/accuracy, upload time, processing state (new rows default to `PENDING`), and reports. Image bytes are not stored in PostgreSQL.
- `PotholeReport`: required photo, JSON bounding box, confidence, severity, review state, and optional reviewer.
- `MaintenanceTeam`: team name, optional description, and assigned tickets.
- `MaintenanceTicket`: exactly one unique report, optional team, priority, status, and optional resolution time.
- `TicketUpdate`: required ticket and updating user, status snapshot, optional notes/evidence path, and creation time.

UUID primary keys and database foreign keys are used throughout. `MaintenanceTicket.reportId` is unique, so the database prevents multiple tickets for a report. Enum defaults set new users to `INSPECTOR`, photos/reports/tickets to their initial statuses. Foreign-key deletions use PostgreSQL/Prisma's restrictive default to avoid silently deleting audit history.

Sessions use `ON DELETE CASCADE` when a user is deleted; current account-management endpoints deactivate rather than delete accounts. Role changes and deactivation/reactivation explicitly delete the account's existing sessions. Expired sessions are rejected when used and their session row is removed.

## Indexes

The schema indexes relation keys and common query dimensions, including photo processing status/time, report review status/severity/time, ticket team/status/priority/time, and update ticket/time. Email uniqueness and ticket/report uniqueness are enforced by unique indexes. The spatial location index uses GiST and is declared in SQL because Prisma does not represent that PostGIS index configuration.

Latitude and longitude are stored as decimal values (`latitude` scale 6, `longitude` scale 6); GPS accuracy uses scale 2. A trigger writes a `geography(Point, 4326)` location for rows with both coordinates and clears it when either coordinate is null. Point construction uses longitude as X and latitude as Y. Spatial querying APIs and validation of geographic ranges are not implemented yet.

## Operational notes

- Never put uploaded image bytes in the database; the schema stores only randomized relative filenames.
- `UPLOAD_DIRECTORY` defaults to `../data/uploads` resolved from the frontend process working directory. Keep it outside `frontend/public`, persistent, and private. `MAX_UPLOAD_FILE_SIZE_BYTES` defaults to `10485760` (10 MiB); at most 10 files are accepted per request.
- The checked-in migration must be applied to a real PostGIS database before the schema is available.
- Apply all migrations from `frontend/` with `npm run db:migrate`; use `npm run db:migrate:dev -- --name <name>` to generate/apply a schema migration during development.
- To provision the first admin, configure `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, and `INITIAL_ADMIN_PASSWORD`, then run `npm run db:seed:admin`. The command serializes concurrent provisioning and refuses if any administrator exists.
