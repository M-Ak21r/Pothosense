# Architecture

## Current components

- `frontend/` is the Next.js App Router project and owns the Prisma schema and migrations.
- `ai-service/` is an independent FastAPI process. Its only route is `/health`; there is no inference or database integration.
- PostgreSQL with PostGIS is the shared persistence target. A local PostGIS container is defined in `compose.yaml`.
- Photo storage is represented by a configurable `UPLOAD_DIRECTORY` outside `frontend/public`. There is no storage implementation yet.

The frontend and AI service have separate manifests and can be installed and started independently. No authentication, upload endpoint, browser UI, or service-to-service API is present.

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

## Architectural limits

This is a local-development foundation, not a deployed system. The database container uses a persistent local volume and is not production hardening. The AI process does not load a model, access photos, or communicate with the web application.
