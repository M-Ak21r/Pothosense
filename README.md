# Pothosense

Pothosense is a municipal road-monitoring platform foundation. Stage 3 adds private road-photo uploads and EXIF GPS extraction to the authenticated Next.js application while preserving the existing authentication, database, and service architecture.

## Current scope

- Next.js App Router frontend scaffold with JavaScript, Tailwind CSS, shadcn/ui configuration, and Lucide React.
- Independent FastAPI service scaffold with a process health endpoint only.
- Email/password authentication with bcrypt password hashes, HTTP-only database-backed sessions, and logout.
- Login throttling per normalized account and client IP.
- Administrator and inspector roles; administrators can create accounts, change roles, and deactivate/reactivate accounts.
- Authenticated inspectors and administrators can upload up to 10 JPEG/PNG images per batch, with a default 10 MiB per-image limit, previews, progress, and retry.
- Original photos are stored outside `frontend/public` under `UPLOAD_DIRECTORY`; randomized managed filenames and authorized image retrieval keep files private.
- GPS coordinates and horizontal positioning error are extracted from EXIF when available. Photos without valid GPS are still saved with nullable coordinates and `PENDING` processing status.
- PostgreSQL/Prisma schema for users, sessions, photos, pothole reports, maintenance teams, maintenance tickets, and ticket updates.
- PostGIS geography storage and a GiST index for future location queries.

There is no public registration. AI inference, report review, manual map placement, and ticket management remain later-stage work.

## Technology

- Frontend: Next.js, React, JavaScript, Tailwind CSS, shadcn/ui, Lucide React
- Authentication: bcryptjs password hashing; random opaque session tokens stored as SHA-256 hashes in PostgreSQL
- Persistence: PostgreSQL, Prisma ORM, PostGIS
- Image validation/metadata: `sharp` for bounded full-image decoding and `exifr` for EXIF GPS parsing
- AI service foundation: Python, FastAPI, Uvicorn
- Planned later model integration: YOLOv8 (not included or configured at this stage)

## Architecture

The frontend and AI service have separate dependency manifests and environment files. Prisma schema and migrations live with the frontend; the AI service has no database integration yet. Uploaded originals live in the configurable local `UPLOAD_DIRECTORY` outside `frontend/public`; the database stores a randomized relative filename. See [Architecture](docs/ARCHITECTURE.md) for session, authorization, and storage behavior.

```text
.
├── ai-service/
│   ├── app/
│   
│   └── requirements.txt
├── docs/
│   ├── AI-MODEL.md
│   ├── API.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── DEVELOPMENT-LOG.md
│   └── USER-GUIDE.md
├── frontend/
│   ├── app/
│   ├── components/
│   ├── lib/
│   ├── prisma/
│   ├── public/
│   ├── types/
│   ├── .env.example
│   └── package.json
├── compose.yaml
└── .env.example
```

`components/`, `public/`, and `types/` are extension points and currently contain no application features.

## Prerequisites

- Node.js 20.9 or later and npm
- Python 3.10 or later and pip
- Docker with Docker Compose, or PostgreSQL with the PostGIS extension installed

## Install and configure

1. Copy the environment templates:

   ```sh
   cp frontend/.env.example frontend/.env
   cp ai-service/.env.example ai-service/.env
   ```

   `frontend/.env` configures Prisma, the frontend, uploads, and optional initial-admin provisioning. Never commit the copied `.env` files.
   `DATABASE_URL` is required. `UPLOAD_DIRECTORY` defaults to `../data/uploads` relative to the frontend process working directory and must point to a persistent private local directory outside `frontend/public`. `MAX_UPLOAD_FILE_SIZE_BYTES` defaults to `10485760` (10 MiB) and must be a positive safe integer. Each request accepts at most 10 files. Set `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, and `INITIAL_ADMIN_PASSWORD` only when provisioning the first admin. `AI_SERVICE_URL` is reserved for later integration. No static auth secret is needed; session tokens are random and only their hashes are persisted.
   The hard multipart body limit is `(MAX_UPLOAD_FILE_SIZE_BYTES × 10) + 1048576` bytes. With the default per-image limit, it is `105906176` bytes (101 MiB). The limit is enforced both by numeric `Content-Length` fast rejection and while reading the request stream, so missing or inaccurate headers do not bypass it.

2. Install frontend dependencies:

   ```sh
   cd frontend
   npm install
   ```

3. Install AI-service dependencies in an isolated virtual environment:

   ```sh
   cd ../ai-service
   python3 -m venv .venv
   . .venv/bin/activate
   python -m pip install -r requirements.txt
   ```

## Database setup

From the repository root, start the PostGIS-enabled PostgreSQL container:

```sh
docker compose up -d db
```

The local container's host port binds to loopback and uses trust authentication on its private Compose network; this is for local development only. To use an existing or shared database, set a password-protected `DATABASE_URL` in `frontend/.env` and ensure the database role can install PostGIS or that an administrator has already run `CREATE EXTENSION postgis;`.

From `frontend/`, generate the Prisma client and apply the checked-in migrations:

```sh
npm run db:generate
npm run db:migrate
```

Create the first administrator from configured environment values (no public provisioning route exists):

```sh
# Set INITIAL_ADMIN_NAME, INITIAL_ADMIN_EMAIL, and INITIAL_ADMIN_PASSWORD in frontend/.env
npm run db:seed:admin
```

The command refuses to run if an administrator already exists. Use a unique, strong password and deliver it securely; password change and reset workflows are not implemented.

For schema changes during development, use `npm run db:migrate:dev -- --name <migration-name>`. See [Database documentation](docs/DATABASE.md) for spatial-column details and migration prerequisites.

## Run the services

Start the frontend from `frontend/`:

```sh
npm run dev
```

The Next.js development server is available at <http://localhost:3000>. Sign in at `/login`; the first administrator can then create inspector and administrator accounts. Authenticated users land on `/dashboard`, where both inspectors and administrators can open `/upload`.

Uploaded images are written privately to `UPLOAD_DIRECTORY` with mode `0600`; directories are created with mode `0700`. Preserve this directory across deploys and back it up according to local data-retention policy. The original bytes are retained. The API does not expose a static URL or filesystem path.

Start the AI-service scaffold from `ai-service/` with its virtual environment active:

```sh
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The only application endpoint is `GET /health`; it confirms that the FastAPI process responds and does not perform inference.

## Checks

From `frontend/`:

```sh
npx prisma validate
npm run db:generate
npm run lint
npm test
npm run build
```

The default test run covers credential validation, request-origin checks, rate limits, upload validation, EXIF parsing, and storage cleanup. HTTP authentication and photo integration tests require a fresh disposable PostGIS database with migrations applied and no active administrators, plus a running frontend pointed at that same database:

```sh
AUTH_TEST_BASE_URL=http://127.0.0.1:3000 PHOTO_TEST_BASE_URL=http://127.0.0.1:3000 npm test -- --test-concurrency=1
```

The integration tests create and clean up their own accounts, photos, and stored files. They cover login, authorization, account deactivation, logout, concurrent admin demotions, request-origin rejection, photo batch uploads, and inspector/admin image access. The login limiter is in-memory and is not suitable for horizontally scaled deployments.

## Documentation

See `docs/` for the architecture, schema, API surface, AI-model status, user-facing limitations, and implementation log. Documentation describes only what is implemented today.
