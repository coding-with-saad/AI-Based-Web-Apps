# FixQuest AI — Backend

FastAPI backend for FixQuest AI. Backend phases 03–13 are implemented: app
entry point, settings, CORS, logging, MongoDB repositories/indexes, health and
readiness, auth/profile, owner-scoped appliances/diagnoses/maintenance/
warranties, the AI diagnosis safety pipeline, the technician directory, and
admin APIs with DB-role authorization and audit records.

Phase 20 additionally verified the running API against a disposable local
MongoDB: CORS, registration/login, UTC/datetime and ObjectId serialization,
bounded pagination, owner isolation, admin role re-checks, and the technician/
admin flows. The automated suite remains isolated (mongomock, no production
data). See `../frontend/README.md` for the browser E2E entry point.

## Requirements

- Python 3.13 (tested with 3.13.14)
- `python` on PATH (the `py` launcher may be unavailable on this machine)

## Setup (Windows PowerShell)

```powershell
cd "D:\Web Project\FixQuest_AI\backend"

# Create the virtual environment only if it does not exist
if (-not (Test-Path ".venv")) { python -m venv .venv }

.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
pip install -r requirements-dev.txt
```

Copy the environment template and fill in local values:

```powershell
Copy-Item .env.example .env
```

`.env` is git-ignored. Never commit real secrets.

## Run

```powershell
uvicorn app.main:app --reload
```

- API: `http://127.0.0.1:8000`
- Health (liveness): `http://127.0.0.1:8000/api/v1/health`
- Readiness (DB ping): `http://127.0.0.1:8000/api/v1/health/ready`
- Swagger UI: `http://127.0.0.1:8000/docs`

For Render deployment, production environment variables, Atlas setup, and the
release checklist, see `../docs/deployment.md`. In production
(`ENVIRONMENT=production`), the app refuses to start with a placeholder/short
`SECRET_KEY` or a wildcard CORS origin. No deployment is performed or claimed by
the repository itself.

Run the isolated backend suite with:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

### Errors, request IDs, logging, pagination

- All failures use one envelope: `{"error":{"code","message","details?"},"request_id"}`.
- Every response includes `X-Request-ID`; a valid client value is echoed,
  otherwise one is generated.
- Handlers cover validation (422), auth (401), forbidden (403), not-found (404),
  conflict/duplicate-key (409), rate limit (429), and unexpected errors (500).
  Client responses never include stack traces or exception text.
- Logs are single-line JSON with a fixed field whitelist (no bodies, query
  strings, secrets, or tracebacks).
- Pagination uses `page` (>=1) and `page_size` (1–100, default 20) via
  `PaginationParams`; responses use the `Page` envelope.
- Datetimes serialize as UTC ISO 8601 ending in `Z`.

### Authentication

- Endpoints: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`,
  `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me` (also under `/api/auth/*`).
- Passwords use **Argon2id**; hashes are never returned.
- JWT access tokens (`HS256` by default, `ACCESS_TOKEN_EXPIRE_MINUTES`); the
  server re-checks role from MongoDB, so token claims cannot escalate privileges.
- Registration always creates `role="user"`; duplicate emails → `409`.
- Profile updates allow only `full_name` and (verified) password changes.
- Auth rate limiting is expected at the deployment layer; see
  `docs/auth.md` for token-storage trade-offs and the rate-limit strategy.
- Auth tests use an isolated in-memory Mongo (`mongomock`) with a unique email
  index; no production data is touched.
- Test runs are forced to `ENVIRONMENT=test` with an empty `MONGODB_URI` by
  `tests/conftest.py`. In that mode the app refuses any database whose name does
  not end in `_test` or that contains a production-like segment
  (`prod`/`production`/`prd`/`live`), enforced in `app/db/client.py` before a
  Mongo client is created.

### Appliances

- Owner-scoped CRUD: `POST/GET /api/v1/appliances`, `GET/PUT/DELETE
  /api/v1/appliances/{id}`.
- Fields: `name`, `category` (enum), optional `brand`, `model`, `serial_number`,
  `location`, `purchase_date`, `notes`; server-owned `status`, timestamps.
- `purchase_date` cannot be in the future; stored as UTC midnight, returned as a
  date.
- List supports `page`, `page_size`, `category`, `status`, `search`
  (name/brand/model, case-insensitive). Default list shows `active` only; use
  `?status=retired` for archived items.
- `DELETE` is a **soft delete** (`status="retired"`); the document and any
  historical references/snapshots are preserved. Invalid/unknown ids → `404`.
- Cross-user access always returns `404`; queries are scoped by `owner_id`.

### AI diagnosis engine

- Provider interface (`DiagnosisProvider`) + OpenAI-compatible async `httpx`
  implementation; configurable via `AI_*` env (server-side only).
- Strict output schema (`app/ai/schema.py`): summary, possible causes, safe
  checks, urgency enum, warnings, next steps, professional-help flag, disclaimer.
- Deterministic safety screening overrides advice for smoke, sparks, burning
  smell, shock, gas smell, overheating, exposed wiring, water+electricity, fire.
- Blocked risky instructions (panels, wiring, bypassing safety, refrigerant/gas
  work, cutting wiring) are never emitted; unsafe AI output is rejected.
- Missing key / timeout / malformed output never fabricate a diagnosis. For
  hazardous input, a clearly labeled deterministic safety-only response is used.
- Symptoms are untrusted input (length-bounded, fenced in the prompt).
- See `docs/ai.md`; orchestration lives in `app/services/diagnosis_service.py`.

### Diagnosis history & feedback

- `POST /api/v1/diagnoses` — auth; persists owner, optional appliance reference
  **and snapshot**, full symptoms + `input_summary`, validated `ai_response`,
  `safety_*`, `ai_generated`, provider/model ids (not secrets),
  `schema_version`, `prompt_version`, `status`, UTC timestamps.
- `GET /api/v1/diagnoses` — owner-scoped, newest first; `page`, `page_size`,
  `appliance_id?`, `urgency?`; returns a `Page` envelope.
- `GET /api/v1/diagnoses/{id}` — owner-scoped; `404` for invalid/unknown/foreign
  ids. History reopens after appliance soft-delete via the stored snapshot.
- `POST /api/v1/diagnoses/{id}/feedback` — `{helpful: bool, corrected_category?,
  note?}`. Stored in the separate `feedback` collection; `409` on duplicate.
  Feedback never mutates `ai_response` and never triggers retraining.
- Failed provider calls with non-hazardous input are not persisted (`503`);
  hazardous input on failure persists a labeled deterministic safety-only record.

### Maintenance planner

- Owner-scoped CRUD under `/api/v1/maintenance` (and `/api/maintenance`):
  create/list/detail/update/delete plus `POST /{id}/complete`.
- Fields: optional `appliance_id`, `title`, `description`, optional `category`,
  date-only `due_date`, `recurrence`, `status` (`pending|completed|skipped`),
  `completed_at`, timestamps, server-owned `next_task_id` link.
- List filters: `status`, `appliance_id`, inclusive `due_before`; ordered by
  `due_date` then `created_at`.
- Due indicators (`is_overdue`, `is_upcoming` = pending within 7 days,
  `days_until_due`) are computed at read time; nothing is stored.
- Completing a recurring task creates the next pending occurrence once (monthly /
  quarterly / semi-annual / annual, day clamped to month length). Re-completing
  or completing a skipped task → `409`.
- **No push/email/SMS reminders** exist or are claimed; indicators are in-app
  only. Tests cover boundaries, ownership, transitions, and recurrence.
- `DELETE` is a soft delete (`deleted_at`); the record is retained and hidden
  from owner-facing list/detail queries.

### Warranty tracking

- Owner-scoped CRUD under `/api/v1/warranties` (and `/api/warranties`):
  create/list/detail/update/delete.
- Fields: optional `appliance_id`, server-captured `appliance_snapshot`,
  `provider_name`, `policy_number`, `coverage_summary`, date-only `starts_on` /
  `expires_on` (expiry ≥ start), optional document metadata, timestamps.
- List filters: `appliance_id`, inclusive `expiring_before`; ordered by
  `expires_on` ascending.
- Status is derived server-side on every read: `not_started` (starts in future),
  `expired`, `expiring_soon` (today … +30 days), else `active`. Client-supplied
  status is rejected. `days_until_expiry` is signed.
- **Document uploads are unavailable** (no secure storage configured). Only
  `document` metadata (`file_name`, optional `content_type`/`size_bytes`) is
  accepted; file bytes, URLs, and storage paths are rejected. Responses report
  `document_upload_available: false`.
- `DELETE` is a soft delete (`deleted_at`); records are retained and hidden from
  owner-facing queries. Tests cover date boundaries, IDs, ownership, and
  metadata-only documents.

### Technician directory (informational only)

- Authenticated read at `GET /api/v1/technicians` (and `/api/technicians`):
  only `is_active:true`; filters `category`, `service_area`; ordered by name.
  Archived ids return `404` publicly.
- Admin-only writes at `/api/v1/admin/technicians` (and `/api/admin/technicians`):
  list (incl. archived), detail, create, update, `POST /{id}/archive`, and a
  soft `DELETE` alias. Non-admin → `403`; anonymous → `401`.
- Fields: `name`, optional `business_name`, `service_categories`, `service_area`,
  optional contact/description, admin-recorded `verification_status`
  (`unverified` default), `verified_at`, `is_active`, `archived_at`, timestamps.
- **Not a marketplace**: no booking, availability, pricing, ratings, or
  certification fields/claims. `verification_status` is directory state only;
  servers do not invent verification.
- Demo records are server-marked (`is_demo`) and always return a fictional
  `demo_notice`; seed with `python scripts/seed_demo_technicians.py --yes`
  (idempotent, `unverified`, clearly fictional names/descriptions).

### Admin APIs

- All admin routes require `role="admin"` **re-checked from the database** on
  every request (JWT claims are not trusted). Anonymous → `401`, non-admin →
  `403`.
- `GET /api/v1/admin/users` — paginated/searchable minimal user list (no hashes,
  no tokens). `PATCH /api/v1/admin/users/{id}` — set `role`/`is_active`; admins
  cannot demote/deactivate themselves and the last active admin cannot be
  removed (`409`).
- `GET /api/v1/admin/stats` — count-only bounded aggregates across collections.
- `GET /api/v1/admin/feedback` + `POST /api/v1/admin/feedback/{id}/review` —
  approve/reject feedback; only review fields change, never AI output.
- `GET /api/v1/admin/audit-logs` — newest-first actor/time entries for
  sensitive admin actions (`admin.user.update`, `admin.feedback.review`,
  `admin.technician.create/update/archive`). Only non-sensitive metadata is
  stored; secrets/tokens/full bodies are never logged.
- Tests cover normal-user denial on every admin route, self-lockout,
  minimal-field exposure, feedback review, audit entries, and stats counts.

The server starts **without** MongoDB or an AI provider configured. Readiness
returns `503` with `{"status":"degraded","database":"not_configured"}` until
`MONGODB_URI` is set and reachable.

### MongoDB behavior

- The client is lazy: nothing connects at import time.
- On startup, if `MONGODB_URI` is set, the app pings the DB and creates indexes
  idempotently. If the DB is unreachable, startup still succeeds and readiness
  reports `unavailable` (it never crashes the API).
- Index creation uses `create_indexes` (idempotent); nothing is ever dropped.
- Tuning env vars: `MONGODB_SERVER_SELECTION_TIMEOUT_MS`,
  `MONGODB_CONNECT_TIMEOUT_MS`, `MONGODB_SOCKET_TIMEOUT_MS`,
  `MONGODB_MAX_POOL_SIZE`, `MONGODB_MIN_POOL_SIZE`.

## Test

```powershell
.\.venv\Scripts\Activate.ps1
pytest
```

## Layout

```
backend/
├── app/
│   ├── main.py            # app factory, CORS, error handlers, router mounts
│   ├── ai/                # provider, strict schema, deterministic safety rules
│   ├── core/              # config, errors, deps/auth, logging, middleware, ids
│   ├── db/                # lazy PyMongo client, collections, indexes
│   ├── repositories/      # owner-scoped data access
│   ├── routes/            # health, auth, appliances, diagnoses, maintenance,
│   │                      # warranties, technicians, admin
│   ├── schemas/           # Pydantic request/response contracts
│   └── services/          # orchestration, serialization, derived status
├── tests/                 # isolated mongomock suites (no live data)
├── .env.example
├── pytest.ini
├── requirements.txt
└── requirements-dev.txt
```

## Notes

- Health is served at `/api/v1/health` (canonical) and `/api/health` (compat alias).
- CORS origins come from `FRONTEND_URL` (comma-separated supported).
- MongoDB is never contacted at import time. When `MONGODB_URI` is configured,
  startup pings it and ensures indexes; absent configuration leaves the API
  running with readiness reporting `not_configured`.
