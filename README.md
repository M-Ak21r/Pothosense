# Pothosense

Pothosense is the foundation for a municipal road-monitoring platform. Its intended purpose is to record road defects from photographs and organize their maintenance. This stage establishes the independent web and AI-service projects, PostgreSQL/Prisma persistence, and an initial database schema only.

## Current scope

- Next.js App Router frontend scaffold with TypeScript, Tailwind CSS, shadcn/ui configuration, and Lucide React.
- Independent FastAPI service scaffold with a process health endpoint only.
- PostgreSQL schema for users, photos, pothole reports, maintenance teams, maintenance tickets, and ticket updates.
- PostGIS geography storage and a GiST index for future location queries.

The application does **not** yet provide a user interface, authentication, photo upload, AI inference, report review, or ticket management. There are no screenshots because no user-facing interface has been implemented.

## Technology

- Frontend: Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, Lucide React
- Persistence: PostgreSQL, Prisma ORM, PostGIS
- AI service foundation: Python, FastAPI, Uvicorn
- Planned later model integration: YOLOv8 (not included or configured at this stage)

## Architecture

The frontend and AI service have separate dependency manifests and environment files. Prisma schema and migrations live with the frontend; the AI service has no database integration yet. Images are intended to use a configurable local directory outside `frontend/public`, but upload code and directory creation are not implemented.

```text
.
├── ai-service/
│   ├── app/
│   ├── .env.example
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

1. Copy the environment templates; replace the sample password values with local-only values:

   ```sh
   cp .env.example .env
   cp frontend/.env.example frontend/.env
   cp ai-service/.env.example ai-service/.env
   ```

   `.env` configures the local database container. `frontend/.env` configures Prisma and the frontend. Never commit the copied `.env` files.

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

The template's `DATABASE_URL` is configured for this local container. To use an existing database instead, configure `DATABASE_URL` in `frontend/.env` and ensure the database role can install PostGIS or that an administrator has already run `CREATE EXTENSION postgis;`.

From `frontend/`, generate the Prisma client and apply the checked-in migrations:

```sh
npm run db:generate
npm run db:migrate
```

For schema changes during development, use `npm run db:migrate:dev -- --name <migration-name>`. See [Database documentation](docs/DATABASE.md) for spatial-column details and migration prerequisites.

## Run the services

Start the frontend from `frontend/`:

```sh
npm run dev
```

The Next.js development server is available at <http://localhost:3000>. Its page is intentionally empty at this stage.

Start the AI-service scaffold from `ai-service/` with its virtual environment active:

```sh
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The only application endpoint is `GET /health`; it confirms that the FastAPI process responds and does not perform inference.

## Checks

From `frontend/`:

```sh
npm run lint
npm run build
```

There is no established automated test suite yet. The initial database migration requires a running PostgreSQL server with PostGIS and has not been applied to a provisioned deployment database as part of this source-only setup.

## Documentation

See `docs/` for the architecture, schema, API surface, AI-model status, user-facing limitations, and implementation log. Documentation describes only what is implemented today.
