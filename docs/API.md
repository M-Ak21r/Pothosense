# API

The Next.js application exposes authentication, administrator account-management, authenticated photo-processing, report-review, and maintenance-ticket APIs. There is no public registration endpoint.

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

HTTP integration tests are opt-in. With an isolated, migrated PostgreSQL/PostGIS test database (no active admin accounts) and a running frontend pointed at it, run `AUTH_TEST_BASE_URL=http://127.0.0.1:3000 npm test` from `frontend/`. The suite provisions and removes temporary accounts, photos, and reports. It covers login/authorization, report ownership, pagination/filtering, review permissions and audit-history persistence, account state changes, origin rejection, and rate limiting.

These routes provide account administration; report review and maintenance-ticket routes are documented below.

## Photo routes

Every `/api/photos` route requires an active user session. Mutation requests require a same-origin `Origin` header. Photos and detection data are scoped to their uploader; private file paths and the AI service URL are never returned to the browser.

- `GET /api/photos` — lists the authenticated user's 50 most recent photos with processing status, safe failure text, model version, and per-detection box/confidence/severity.
- `POST /api/photos` — multipart field `file`; accepts JPEG, PNG, or WebP files up to 10 MiB. Before parsing multipart data, the server streams and enforces a 10 MiB + 64 KiB total request limit, regardless of missing or inaccurate `Content-Length`, and cancels oversized request streams. It verifies the byte signature, rejects upload directories under `frontend/public`, extracts valid EXIF GPS latitude/longitude and GPSDOP accuracy (null when absent or invalid), writes the original bytes privately without altering them, creates a `PENDING` row, and returns `201` with the photo id and status.
- `POST /api/photos/{id}/process` — transitions an owned `PENDING` or `FAILED` photo to `PROCESSING`, then makes a server-to-server multipart request to `${AI_SERVICE_URL}/detect` with a 60-second timeout. On success it saves zero or more reports and returns status, detection count, detections, and model information. On failure it returns a safe error, `processingStatus: "FAILED"`, and `retryable: true`; the uploaded file remains. A subsequent call can retry failures. Processing or completed photos return `409`; unknown/non-owned photos return `404`.

The statuses are `PENDING` (saved upload), `PROCESSING` (claimed for inference), `COMPLETED` (including zero detections), and `FAILED` (retryable inference error). If `AI_SERVICE_URL` or `AI_SERVICE_TOKEN` is missing, the processing route returns `503` with `AI_SERVICE_CONFIGURATION` and leaves the photo pending. Stale processing jobs are not automatically recovered. Per-report severity is an approximate box-area heuristic and requires authorized review.

## Report routes

Every report read requires an active session. Inspectors can read reports only when the associated photo was uploaded by their account; administrators can read all reports. The ownership constraint is applied in Prisma queries, including report detail and original-image delivery. Image responses are private/no-store and do not expose stored paths.

- `GET /api/reports` — paginated report detections. Query parameters: `page` (1-based, default `1`), `pageSize` (1–100, default `20`), `search` (exact report UUID), `severity` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `reviewStatus` (`PENDING`, `APPROVED`, `REJECTED`, `DUPLICATE`), `processingStatus` (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`), and inclusive upload dates `from`/`to` in `YYYY-MM-DD` form. Invalid filters return `400`; results are never loaded in full. The response includes `reports`, `pagination` (`page`, `pageSize`, `total`, `pageCount`), and ownership-scoped `summary` counts (`totalDetections`, `pendingReviews`, `approvedDetections`, `rejectedDetections`). Each row includes report/detection data, uploader, photo processing/GPS/dimensions, and review metadata.
- `GET /api/reports/{id}` — returns one report with associated photo metadata, all detections from the same photo, reviewer information, and per-detection review history. A malformed, missing, or non-owned ID returns `404`.
- `GET /api/reports/{id}/image` — serves the original private JPEG, PNG, or WebP only after authentication and the same ownership/admin check. Missing or inaccessible files are not exposed as filesystem paths.
- `PATCH /api/reports/{id}/review` — administrator only and requires same-origin `Origin`. Body: `{"reviewStatus":"APPROVED","verifiedSeverity":"MEDIUM","notes":"..."}` or `{"reviewStatus":"REJECTED","notes":"..."}`. Approvals require a verified severity; rejected detections store null verified severity. Notes are optional, trimmed, and limited to 4,000 characters. The reviewer ID is taken from the authenticated session, never from the body. The route updates current review metadata and creates a review-history row in one transaction. Invalid input returns `400`, inspectors receive `403`, and unknown reports return `404`.

The list response shape is:

```json
{
  "reports": [
    {
      "id": "<report-uuid>",
      "boundingBox": { "x_min": 1, "y_min": 2, "x_max": 100, "y_max": 120 },
      "confidence": 0.91,
      "severity": "MEDIUM",
      "reviewStatus": "PENDING",
      "verifiedSeverity": null,
      "reviewedAt": null,
      "photo": {
        "id": "<photo-uuid>",
        "uploadedAt": "<timestamp>",
        "processingStatus": "COMPLETED",
        "latitude": null,
        "longitude": null,
        "gpsAccuracy": null,
        "imageWidth": 1920,
        "imageHeight": 1080,
        "uploadedBy": { "id": "<user-uuid>", "name": "Inspector" },
        "_count": { "reports": 2 }
      },
      "reviewedBy": null
    }
  ],
  "pagination": { "page": 1, "pageSize": 20, "total": 42, "pageCount": 3 },
  "summary": {
    "totalDetections": 42,
    "pendingReviews": 31,
    "approvedDetections": 9,
    "rejectedDetections": 2
  }
}
```

`GET /api/reports/{id}` wraps the selected detection and photo/detection history as `{"report": {...}}`. A successful review returns `reportId`, `reviewStatus`, `verifiedSeverity`, `reviewedById`, `reviewedAt`, and `reviewNotes`. The JSON examples describe response shapes; values are illustrative.

The report review workflow preserves AI `severity` and `confidence` fields. `verifiedSeverity` is separate and is populated only for approved detections; rejection does not delete the detection. Re-reviewing changes current metadata but retains each prior status, verified severity, reviewer, notes, and timestamp in `PotholeReviewHistory`.

## GIS map route

`GET /api/map` requires an active session. Administrators receive all reports with valid latitude/longitude coordinates; inspectors receive only reports whose photo they uploaded. The query accepts `page` (1-based, default `1`) and `pageSize` (1–500, default `500`); unknown, duplicate, malformed, or out-of-range parameters return `400`. Reports missing either coordinate or outside latitude/longitude ranges are excluded in the database query. The response contains only the report ID, confidence, AI and verified severity, review status, coordinates, a report-image URL pointing to the existing authenticated image route, and ticket ID/status when present. Results are ordered consistently and include `pagination` (`page`, `pageSize`, `total`, `pageCount`).

The `/map` page fetches these bounded pages for the signed-in user's map, then applies severity, review, and maintenance filters client-side. Severity filtering uses verified severity when set and otherwise AI severity. Summary counts cover the complete GPS-tagged authorized result set rather than only filtered markers. Original image bytes remain private and are loaded through `GET /api/reports/{id}/image`.

## Maintenance ticket and team routes

Every ticket route requires an active session. Administrators can list and manage all tickets; inspectors can list and view tickets only when the linked report belongs to one of their uploaded photos. Ticket mutations and all team mutations independently require an administrator and a same-origin `Origin` header. The team directory is administrator-only; inspectors receive the assigned team's details within each authorized ticket response.

- `GET /api/maintenance/tickets` — server-paginated ticket list. Query parameters: `page` (1-based, default `1`), `pageSize` (1–100, default `20`), `status` (`OPEN`, `ASSIGNED`, `IN_PROGRESS`, `RESOLVED`, `CANCELLED`), `priority` (`LOW`, `MEDIUM`, `HIGH`, `URGENT`), `teamId` (UUID), and inclusive ticket creation dates `from`/`to` in `YYYY-MM-DD` form. Inspector ownership is applied in the database query. Invalid filters return `400`.
- `GET /api/maintenance/tickets/{id}` — ticket, linked report/photo metadata, team, and chronologically ordered ticket history. Invalid or non-owned IDs return `404`; private image bytes are still served only by `GET /api/reports/{reportId}/image`.
- `POST /api/maintenance/tickets` — administrator only. Body: `{"reportId":"<uuid>","priority":"HIGH","notes":"..."}`. Only `APPROVED` reports can be ticketed. The database's unique report constraint prevents duplicates, including concurrent requests. Creator and initial history actor are taken from the authenticated session. Returns `201`; pending/rejected reports and duplicate creation return `409`.
- `PATCH /api/maintenance/tickets/{id}` — administrator only. Body contains `priority` and/or `notes`. A meaningful change creates an audit entry in the same transaction. Unknown fields, including actor IDs, are rejected.
- `PATCH /api/maintenance/tickets/{id}/status` — administrator only. Body: `{"status":"IN_PROGRESS","notes":"..."}`. Allowed transitions are `OPEN → ASSIGNED|CANCELLED`, `ASSIGNED → IN_PROGRESS|CANCELLED`, and `IN_PROGRESS → RESOLVED|CANCELLED`. `ASSIGNED` requires an existing team. Invalid transitions return `409`.
- `PATCH /api/maintenance/tickets/{id}/assignment` — administrator only. Body: `{"teamId":"<uuid>","notes":"..."}`. Only active teams can be assigned. Assigning an `OPEN` ticket also moves it to `ASSIGNED`; reassignment records the previous/new team without changing status. Resolved/cancelled tickets cannot be assigned.
- `GET /api/maintenance/teams` — administrator-only team directory, including contact details, active state, and ticket count. Optional `active=true|false|all` filter.
- `POST /api/maintenance/teams` — administrator only. Body includes required `teamName` and optional `description`, `contactEmail`, and `contactPhone`; returns `201`.
- `PATCH /api/maintenance/teams/{id}` — administrator only. Updates team details and/or `isActive`. There is no separate team login or team deletion API.

Ticket creation locks the report while verifying approval and inserting the ticket/history. Ticket assignment and lifecycle edits lock the ticket row; team assignment also locks and validates the team. Every creation, status, assignment, priority, and notes change writes a `TicketUpdate` with the session-derived actor and relevant old/new values in the same transaction. Ticket history is only appended by these APIs.

## AI service

`ai-service/app/main.py` exposes:

- `GET /health` — returns `{"status":"ok","service":"ai-service"}` when the FastAPI process is serving requests.
- `POST /detect` — requires the configured `AI_SERVICE_TOKEN` bearer credential and multipart field `file`; accepts JPEG, PNG, or WebP up to 10 MB and 25 million pixels. Returns pothole-only pixel bounding boxes, confidence scores, detection count, image dimensions, and model id/checkpoint version. Invalid images return `400`; unsupported types return `415`; missing/unavailable/checksum-invalid model weights or missing service-auth configuration return `503`.

Run it from `ai-service/` with the virtual environment active:

```sh
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

FastAPI's generated OpenAPI documentation describes these endpoints at `/docs`. The service has no database or Prisma integration and never reads the frontend's private upload directory; the Next.js server sends image bytes over the configured private service URL. The URL and bearer token are server environment variables and are not sent to browser code.
