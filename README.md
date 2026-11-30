# Pothosense

Pothosense is a municipal road-monitoring platform. Stage 4 adds private road-photo uploads, pothole detection through an independent FastAPI service, and retryable processing to the Next.js application.

## Current scope

- Next.js App Router frontend with JavaScript/JSX throughout, Tailwind CSS, shadcn/ui configuration, and Lucide React.
- Independent FastAPI service with `/health` and multipart `POST /detect` endpoints.
- Email/password authentication with bcrypt password hashes, HTTP-only database-backed sessions, and logout.
- Login throttling per normalized account and client IP.
- Administrator and inspector roles; administrators can create accounts, change roles, and deactivate/reactivate accounts.
- PostgreSQL/Prisma schema for users, sessions, photos, pothole reports, maintenance teams, maintenance tickets, and ticket updates.
- PostGIS geography storage and a GiST index for future location queries.
- Authenticated JPEG, PNG, and WebP uploads (10 MiB per-image limit; multipart bodies capped at 10 MiB + 64 KiB) stored outside `frontend/public`; inference results are stored as one report per detected pothole.
- GPS latitude/longitude and GPSDOP accuracy are extracted from valid EXIF when available; missing or invalid coordinates remain null. The original image bytes are preserved.
- Processing state transitions, sanitized failure messages, timeout handling, and owner-initiated retry without deleting the original upload.
- Provisional visual severity estimate based only on each detection box's share of the image area; all results need authorized review.
- Paginated, filterable `/reports` dashboard with inspector ownership scoping, protected original-image delivery, bounding-box details, and OpenStreetMap previews for valid GPS metadata.
- Dedicated `/map` GIS monitoring page with severity-coded, clustered markers; combined review/severity/ticket filters; scoped summaries; and private report-image previews.
- Administrator review of each detection, with verified severity stored separately from AI severity/confidence and append-only review history.
- Administrator maintenance tickets created only from approved reports, with team assignment, validated status transitions, and transactional ticket history.
- Read-only inspector ticket access scoped to their own reports, plus administrator maintenance-team management and active-team assignment controls.

There is no public registration or video processing. Tickets are created by administrators after report approval; automatic ticket generation is not implemented. The GIS map, report previews, and linked ticket details use available GPS metadata and retain authenticated report-image access.

## Technology

- Frontend: Next.js, React, JavaScript/JSX, Tailwind CSS, shadcn/ui, Lucide React
- Authentication: bcryptjs password hashing; random opaque session tokens stored as SHA-256 hashes in PostgreSQL
- Persistence: PostgreSQL, Prisma ORM, PostGIS
- AI service: Python, FastAPI, Uvicorn, Pillow, Ultralytics YOLOv8
- Model: `vinothvikas1987/pothole-detection-yolov8` YOLOv8s road-distress checkpoint with a pothole class; weights are downloaded separately and checksum-verified

## Architecture

The frontend codebase uses JavaScript/JSX with `jsconfig.json` for import aliases. The frontend and AI service have separate dependency manifests and environment files. Prisma schema and migrations live with the frontend; the AI service has no database or Prisma integration. The frontend stores images under `UPLOAD_DIRECTORY` outside `frontend/public` and sends image bytes to the private server-side `AI_SERVICE_URL`. See [Architecture](docs/ARCHITECTURE.md).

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

   `frontend/.env` configures Prisma, the frontend, private uploads, the server-to-server AI URL/token, and optional initial-admin provisioning. `ai-service/.env` configures the model path, expected checksum, inference confidence, and matching AI service token. Generate a long random token (for example `openssl rand -hex 32`) and set the same value in both env files. Never commit copied `.env` files.
   `DATABASE_URL`, `AI_SERVICE_URL`, `AI_SERVICE_TOKEN`, and `UPLOAD_DIRECTORY` are required for photo processing. Set `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, and `INITIAL_ADMIN_PASSWORD` only when provisioning the first admin. The application does not need a static auth secret: session tokens are generated randomly, and only their hashes are persisted.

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

The Next.js development server is available at <http://localhost:3000>. Sign in at `/login`; the first administrator can then create inspector and administrator accounts. Authenticated users can upload photos from `/photos` and view reports at `/reports`. Administrators can review detection results; inspectors see only reports from their own uploads.

Download and verify the selected model checkpoint from its published model card. From the repository root:

```sh
mkdir -p ai-service/models
curl -L 'https://huggingface.co/vinothvikas1987/pothole-detection-yolov8/resolve/main/best.pt' \
  -o ai-service/models/best.pt
echo '8b8a587c021bd1a497912d59e5b379f4876655c7296399ccd3ebee608b3694f1  ai-service/models/best.pt' | sha256sum -c -
```

Start the AI service from `ai-service/` with its virtual environment active and model configuration exported:

```sh
set -a
. ./.env
set +a
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

`GET /health` checks the process. `POST /detect` accepts multipart field `file` and returns zero or more detections. Inference returns HTTP 503 until the expected checkpoint is available. The AI service never accesses PostgreSQL or the private upload directory.

## Checks

From `frontend/`:

```sh
npm run lint
npm test
npm run build
```

The default test run covers credential validation, request-origin checks, rate limits, bounded uploads, EXIF GPS parsing, AI configuration, photo processing outcomes, and report filtering/review behavior. From `ai-service/`, run `python -m pytest` for FastAPI endpoint tests. HTTP authentication integration tests use a disposable PostGIS database with migrations applied and no active administrator accounts, with the frontend running against that same database:

```sh
AUTH_TEST_BASE_URL=http://127.0.0.1:3000 npm test
```

The integration tests create and clean up their own accounts, photos, and reports. They exercise login, authorization, report ownership, pagination/filtering, report-review permissions and audit history, account deactivation, logout, concurrent admin demotions, origin rejection, and the HTTP 429 response. Photo processing tests mock the AI service; model performance on real municipal imagery has not been evaluated. The login limiter is in-memory and is not suitable for horizontally scaled deployments.

## Documentation

See `docs/` for the architecture, schema, API surface, selected model and licensing, user guide, and implementation log. Model metrics published by the model author are not independently validated by this project.
