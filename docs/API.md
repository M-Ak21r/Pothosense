# API

The Next.js application exposes authentication and administrator account-management APIs. There is no public registration endpoint, and no photo, report, or maintenance-ticket API is implemented.

All JSON request bodies are validated server-side. User listings and mutations return only name, email, role, activity state, and creation time; password hashes and session tokens are never returned. Browser mutations reject a supplied cross-origin `Origin` header. The session cookie is HTTP-only, SameSite=Lax, and Secure in production.

## Authentication routes

- `POST /api/auth/login` — body: `{"email":"...","password":"..."}`. Normalizes email and verifies the active account and password. On success, sets the session cookie and returns `{"success":true}`. Invalid/inactive credentials return the same generic `401` error.
- `POST /api/auth/logout` — deletes the current database session and expires the session cookie. Returns `{"success":true}`.

## Administrator user routes

Every `/api/admin/users` route independently requires an active `ADMIN` session. Unauthenticated requests receive `401`; an inspector receives `403`.

- `GET /api/admin/users` — returns users ordered by creation time, with `id`, `name`, `email`, `role`, `isActive`, and `createdAt`.
- `POST /api/admin/users` — body: `{"name":"...","email":"...","password":"...","role":"INSPECTOR"}` (role may also be `ADMIN`). Passwords must be at least 12 characters and no more than 72 UTF-8 bytes. Returns `201` with the safe user fields; duplicate email returns `409`.
- `PATCH /api/admin/users/{id}` — body contains `role` and/or `isActive`. Role changes and deactivation/reactivation revoke all sessions for that account. The last active administrator cannot be demoted or deactivated; administrators cannot change their own access.

These are the only implemented application APIs. They do not constitute inspector photo or maintenance workflows.

## AI-service scaffold

`ai-service/app/main.py` exposes one process health endpoint:

- `GET /health` — returns `{"status":"ok","service":"ai-service"}` when the FastAPI process is serving requests.

Run it from `ai-service/` with the virtual environment active:

```sh
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

FastAPI's generated OpenAPI documentation describes this health endpoint at `/docs`; there are no detection, upload, or database endpoints in the AI service.
