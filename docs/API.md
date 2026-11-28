# API

The Next.js application exposes authentication and administrator account-management APIs. There is no public registration endpoint, and no photo, report, or maintenance-ticket API is implemented.

All JSON request bodies are validated server-side. User listings and mutations return only name, email, role, activity state, and creation time; password hashes and session tokens are never returned. Browser mutations reject missing or mismatched `Origin` headers. The expected origin uses the request host/protocol, including trusted `X-Forwarded-Host` and `X-Forwarded-Proto` when present. The session cookie is HTTP-only, SameSite=Lax, and Secure in production.

## Authentication routes

- `POST /api/auth/login` — body: `{"email":"...","password":"..."}`. Normalizes email and verifies the active account and password. On success, sets the session cookie and returns `{"success":true}`. Invalid/inactive credentials return the same generic `401` error. More than five attempts per normalized email or 30 attempts per client IP in a 15-minute window return generic `429` with a `Retry-After` header.
- `POST /api/auth/logout` — requires a same-origin `Origin` header, deletes the current database session, and expires the session cookie. Returns `{"success":true}`.

## Administrator user routes

Every `/api/admin/users` route independently requires an active `ADMIN` session. Unauthenticated requests receive `401`; an inspector receives `403`.

- `GET /api/admin/users` — returns users ordered by creation time, with `id`, `name`, `email`, `role`, `isActive`, and `createdAt`.
- `POST /api/admin/users` — body: `{"name":"...","email":"...","password":"...","role":"INSPECTOR"}` (role may also be `ADMIN`). Passwords must be at least 12 characters and no more than 72 UTF-8 bytes. Returns `201` with the safe user fields; duplicate email returns `409`.
- `PATCH /api/admin/users/{id}` — body contains `role` and/or `isActive`. Role changes and deactivation/reactivation revoke all sessions for that account. The last active administrator cannot be demoted or deactivated; administrators cannot change their own access.

Both mutating admin routes require a same-origin `Origin` header. `GET /api/admin/users` is read-only and does not require an Origin header.

## Rate-limit and integration-test notes

The MVP limiter keeps fixed-window counters in process memory: five attempts per normalized email and 30 per IP per 15 minutes. A successful login clears that account's counter. Limits are not shared across instances and reset when a process restarts. The IP is taken from the first `X-Forwarded-For` value, then `X-Real-IP`; deployments must use a trusted proxy that overwrites forwarded host, protocol, and IP headers. Use a shared rate-limit store for multi-instance production.

HTTP integration tests are opt-in. With an isolated, migrated PostgreSQL/PostGIS test database (no active admin accounts) and a running frontend pointed at it, run `AUTH_TEST_BASE_URL=http://127.0.0.1:3000 npm test` from `frontend/`. The suite provisions temporary test accounts and removes them afterward.

These are the only implemented application APIs. They do not constitute inspector photo or maintenance workflows.

## AI-service scaffold

`ai-service/app/main.py` exposes one process health endpoint:

- `GET /health` — returns `{"status":"ok","service":"ai-service"}` when the FastAPI process is serving requests.

Run it from `ai-service/` with the virtual environment active:

```sh
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

FastAPI's generated OpenAPI documentation describes this health endpoint at `/docs`; there are no detection, upload, or database endpoints in the AI service.
