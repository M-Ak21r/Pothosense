# API

No application API for users, photos, reports, or maintenance tickets is implemented yet.

## AI-service scaffold

`ai-service/app/main.py` exposes one process health endpoint:

- `GET /health` — returns `{"status":"ok","service":"ai-service"}` when the FastAPI process is serving requests.

Run it from `ai-service/` with the virtual environment active:

```sh
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

FastAPI's generated OpenAPI documentation describes this health endpoint at `/docs`; there are no detection, upload, authentication, or database endpoints.
