# Pothosense

Pothosense is a municipal road-monitoring platform foundation. Stage 2 adds secure authentication and administrator-managed accounts to the Next.js application while preserving the original service and database architecture.

## Current scope

- Next.js App Router frontend scaffold with TypeScript, Tailwind CSS, shadcn/ui configuration, and Lucide React.
- Independent FastAPI service scaffold with a process health endpoint only.
- Email/password authentication with bcrypt password hashes, HTTP-only database-backed sessions, and logout.
- Login throttling per normalized account and client IP.
- Administrator and inspector roles; administrators can create accounts, change roles, and deactivate/reactivate accounts.
- PostgreSQL/Prisma schema for users, sessions, photos, pothole reports, maintenance teams, maintenance tickets, and ticket updates.
- PostGIS geography storage and a GiST index for future location queries.

There is no public registration. The application does **not** yet provide photo upload, AI inference, report review, or ticket management; these remain later-stage work.

## Technology

- Frontend: Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, Lucide React
- Authentication: bcryptjs password hashing; random opaque session tokens stored as SHA-256 hashes in PostgreSQL
- Persistence: PostgreSQL, Prisma ORM, PostGIS
- AI service foundation: Python, FastAPI, Uvicorn
- Planned later model integration: YOLOv8 (not included or configured at this stage)

## Architecture

The frontend and AI service have separate dependency manifests and environment files. Prisma schema and migrations live with the frontend; the AI service has no database integration yet. Images are intended to use a configurable local directory outside `frontend/public`, but upload code and directory creation are not implemented. See [Architecture](docs/ARCHITECTURE.md) for session and authorization behavior.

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

   `frontend/.env` configures Prisma, the frontend, and the optional initial-admin provisioning command. Never commit the copied `.env` files.
   `DATABASE_URL` is required. Set `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, and `INITIAL_ADMIN_PASSWORD` only when provisioning the first admin. `AI_SERVICE_URL` and `UPLOAD_DIRECTORY` are reserved for later stages and are not currently consumed. The application does not need a static auth secret: session tokens are generated randomly, and only their hashes are persisted.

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

The Next.js development server is available at <http://localhost:3000>. Sign in at `/login`; the first administrator can then create inspector and administrator accounts. Authenticated users land on `/dashboard`. The inspector domain workflows are not implemented yet.

Start the AI-service scaffold from `ai-service/` with its virtual environment active:

```sh
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The only application endpoint is `GET /health`; it confirms that the FastAPI process responds and does not perform inference.

## Checks

From `frontend/`:

```sh
npm run lint
npm test
npm run build
```

The default test run covers credential validation, request-origin checks, and rate-limit behavior. To run the HTTP authentication integration tests, use a disposable PostGIS database with migrations applied and no active administrator accounts, start the frontend against that same database, then run:

```sh
AUTH_TEST_BASE_URL=http://127.0.0.1:3000 npm test
```

The integration tests create and clean up their own accounts. They exercise login, authorization, account deactivation, logout, concurrent admin demotions, origin rejection, and the HTTP 429 response. The login limiter is in-memory and is not suitable for horizontally scaled deployments.

## Documentation

See `docs/` for the architecture, schema, API surface, AI-model status, user-facing limitations, and implementation log. Documentation describes only what is implemented today.
