# FixQuest AI — Architecture

> Status: design contract (Phase 02), implementation in progress
> (Phase 14 added the React frontend shell and design system; Phase 15 connected
> authentication, onboarding, profile, logout, and protected routing; Phase 16
> added the live cross-module dashboard summary and appliance inventory
> CRUD/detail views; Phase 17 added the guided diagnosis flow, validated result,
> safety hierarchy, history, and feedback; Phase 18 added the maintenance
> planner and warranty tracking, diagnosis history filters, and local-timezone
> datetime display; Phase 19 added the informational technician directory and
> the protected admin dashboard with user, feedback, technician, and audit
> management; Phase 20 verified the running frontend against the real backend
> and MongoDB, including CORS, session flow, ownership/role enforcement,
> serialization, pagination, and a browser journey through every main module).
> Backend phases 03–13 and frontend phases 14–19 are implemented; Phase 20 is
> integration verification; Phase 21 hardened tests and the test-environment
> guard; Phase 22 completed the internal security/accessibility/responsive/
> performance audit (see `docs/security-audit.md`); Phase 23 adds deployment and
> release documentation for Render, Vercel, and Atlas (see
> `docs/deployment.md`). No deployment has been performed from this repository.
> This document is authoritative for implementation phases 03–23. Where it
> conflicts with `Readme.md`, this document plus `PROJECT_CONTEXT.md` win.

## 1. Purpose & MVP scope

FixQuest AI is a full-stack web platform where household users:

- register / log in / manage a profile,
- manage an appliance inventory,
- submit symptoms and receive AI-assisted, safety-screened troubleshooting,
- review diagnosis history and leave feedback,
- plan/track maintenance and warranties,
- browse an informational technician directory.

Admins manage users, the technician directory, curated content, and view
usage/diagnosis statistics.

**Out of scope for MVP** (requires explicit approval): technician booking /
marketplace, payments, spare-parts commerce, image diagnosis, multilingual,
email/push notifications, advanced analytics, technician availability, booking,
certification guarantees, or verification claims beyond the admin-recorded
directory state.

## 2. Stack & local ports

| Layer            | Technology                                   | Local port |
| ---------------- | -------------------------------------------- | ---------- |
| Frontend (dev)   | React + Vite + TypeScript + Tailwind          | `5173`     |
| Backend API      | Python 3.13 + FastAPI + Pydantic + PyMongo    | `8000`     |
| Database         | MongoDB Atlas (configurable DB name)          | remote     |
| Optional local DB| MongoDB Community, only for local dev         | `27017`    |

- Frontend dev URL: `http://localhost:5173`
- Backend dev URL: `http://127.0.0.1:8000`
- API docs (dev): `http://127.0.0.1:8000/docs`
- Canonical API base path: `/api/v1` (compatibility alias: `/api`)

Deployment target: Vercel (frontend), Render (backend), MongoDB Atlas (database).

## 3. System diagram

```
Browser (React SPA)
   │  HTTPS + JSON + Bearer JWT
   ▼
FastAPI backend  ─────────────►  MongoDB Atlas
   │        (PyMongo, owner-scoped queries)
   │
   └──────────────────────────►  External AI provider (server-side key only)
```

The browser never holds a Mongo URI, AI key, or JWT signing secret. The SPA
only knows `VITE_API_BASE_URL`.

## 4. Responsibilities

### Frontend (React SPA)
- Render UI and forms; client-side validation is UX only, never security.
- Hold the JWT access token in memory only; never persist it to `localStorage`.
  Session state is lost on reload because no refresh-token or HttpOnly-cookie
  flow exists in the current backend contract.
- Call the centralized typed API client; never call the AI provider directly.
- Show loading / empty / error / success states for every data surface.
- Hide disabled/unavailable actions explicitly; no fake controls.

### Backend (FastAPI)
- Authoritative authentication, authorization, and ownership scoping.
- Input validation (Pydantic), consistent error/response envelopes.
- MongoDB access, idempotent index creation, duplicate-key handling.
- AI provider abstraction, timeout, bounded retries, schema validation.
- Deterministic safety screening over the diagnosis path.
- Structured logging (no secrets, no password/token logging).
- Health/readiness endpoints.

### Database (MongoDB Atlas)
- Durable storage; every user-owned document carries `owner_id`.
- Unique/normalized email index; bounded, indexed list queries.
- UTC timestamps. No destructive test operations against real data.

### External AI provider
- Returns structured JSON for a symptom prompt.
- Treated as untrusted/advisory: validated and safety-screened by the backend.
- Failure is surfaced to the user as a clear unavailable state — never faked.

## 5. Backend internal layering

```
app/
├── main.py              # FastAPI app, middleware, router mounts, startup indexes
├── core/
│   ├── config.py        # settings loaded from environment (pydantic-settings)
│   ├── security.py      # password hashing, JWT encode/decode, current-user deps
│   ├── errors.py        # error types + exception handlers
│   └── logging.py       # structured logging setup
├── db/
│   ├── client.py        # Mongo client lifecycle, DB handle
│   └── indexes.py       # idempotent index creation
├── models/              # internal document shapes (dataclasses/typed dicts optional)
├── schemas/             # Pydantic request/response models
├── repositories/        # owner-scoped Mongo queries
├── services/            # business rules (auth, appliances, diagnosis, etc.)
├── ai/
│   ├── provider.py      # abstract DiagnosisProvider
│   ├── providers/       # concrete provider implementation(s)
│   ├── safety.py        # deterministic safety screening
│   └── schema.py        # AI response Pydantic model + validation
└── routes/              # thin HTTP routers calling services
```

Rules:
- Routes validate and delegate; business logic lives in `services/`.
- Every repository read/update/delete for user-owned data takes `owner_id`.
- No route may build a Mongo query from raw user input without validation.
- ObjectIds validated before use; invalid → `404` (or `422` for path params per
  contract) without leaking existence.

## 6. Authentication & roles

- JWT **Bearer** access token in the `Authorization` header.
- Password hashing: **Argon2id**.
- Token claims: `sub` (user id), `role`, `iat`, `exp`, `type="access"`.
- Access token lifetime: `ACCESS_TOKEN_EXPIRE_MINUTES` (default 60).
- No refresh token in MVP (documented as future); client re-authenticates on expiry.
- Roles: `user`, `admin`. Role is read from the token **and** re-checked against
  the DB user on sensitive/admin paths; disabled users are rejected.
- Email normalized (trim + lowercase) and unique.
- `401` for missing/invalid/expired token; `403` for authenticated-but-forbidden;
  ownership mismatch returns `404` (do not reveal other users' resources).

## 7. Request lifecycle & errors

1. CORS + security middleware.
2. Route dependency resolves current user (except public/health routes).
3. Pydantic validates body/query/path.
4. Service applies business rules and owner scoping.
5. Repository hits MongoDB with safe filters.
6. Response serialized to the shared envelope.

All errors use the single error envelope defined in `api-contract.md` (§2).
Unhandled exceptions → `INTERNAL_ERROR` (500) with no internal details leaked.
Validation errors → `VALIDATION_ERROR` (422) with field `details`.

## 8. AI integration & safety

- `AI_PROVIDER` selects a concrete `DiagnosisProvider`; keys/model are
  server-side environment values only.
- Request path: validate symptoms → optional pre-screen → provider call
  (timeout + max 2 retries) → strict Pydantic validation of response →
  deterministic post-screen → persist → return.
- Provider timeout/failure/malformed output → `503 AI_UNAVAILABLE`; **never**
  fabricate an AI response.
- **Deterministic safety screening** is independent of the provider. It scans
  symptom text (and AI output) for hazard signals: smoke, sparks, burning smell,
  electric shock, gas smell, severe overheating, exposed wiring, water + live
  electricity, refrigerant leakage, etc.
  - On match: force `urgency` to `high`/`emergency`, prepend safety warnings,
    restrict `safe_checks` to non-contact actions, set
    `professional_help_recommended=true`.
  - Blocked advice (must never be produced): opening electrical panels, touching
    wiring, bypassing safety devices, handling refrigerants, working on gas
    lines, or any risky repair.
- If the provider is unavailable **and** input is hazardous, return a
  deterministic safety-only response clearly labeled as safety guidance (not an
  AI diagnosis), with `professional_help_recommended=true`.
- User symptom text is untrusted input (length-bounded, trimmed, treated as data).
- Feedback is review-only in MVP; unreviewed feedback never auto-retrains a model.

## 9. CORS

- Allowed origins come from `FRONTEND_URL` (comma-separated list supported).
- Dev: `http://localhost:5173` and, when configured, `http://127.0.0.1:5173`.
- Allowed methods: `GET, POST, PUT, PATCH, DELETE, OPTIONS`.
- Allowed headers: `Authorization, Content-Type`.
- Bearer-token auth means cookies are not used; `allow_credentials` stays `false`
  unless cookie auth is introduced later.
- No wildcard `*` origin in production.

## 10. Environment variables (names only — values are placeholders)

Backend (`backend/.env`, never committed):

| Name | Purpose | Example placeholder |
| --- | --- | --- |
| `APP_NAME` | App label | `FixQuest AI` |
| `ENVIRONMENT` | `development` / `production` / `test` | `development` |
| `SECRET_KEY` | JWT signing secret | `replace_with_long_random_secret` |
| `JWT_ALGORITHM` | JWT signing algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Token lifetime | `60` |
| `MONGODB_URI` | Atlas/local connection string | `mongodb+srv://...` |
| `DATABASE_NAME` | DB name | `fixquest_ai` |
| `AI_PROVIDER` | Provider key | `example_provider` |
| `AI_API_KEY` | Provider secret | `placeholder` |
| `AI_MODEL` | Model id | `example-model` |
| `AI_BASE_URL` | OpenAI-compatible base URL | `https://api.openai.com/v1` |
| `AI_TIMEOUT_SECONDS` | Provider timeout | `20` |
| `AI_MAX_RETRIES` | Bounded retries | `2` |
| `FRONTEND_URL` | Allowed CORS origin(s) | `http://localhost:5173` |
| `LOG_LEVEL` | Logging level | `INFO` |

Frontend (`frontend/.env`, non-secret only):

| Name | Purpose | Example |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Backend base URL | `http://127.0.0.1:8000/api` |

`.env.example` files contain placeholders only. No `.env` is committed.

## 11. Deployment topology

- Frontend → Vercel; build output static; `VITE_API_BASE_URL` set in dashboard.
- Backend → Render; env vars set in dashboard; MongoDB Atlas IP access configured.
- Atlas → separate dev/prod databases/credentials; least-privilege DB user.
- Production CORS allows only the deployed frontend origin.
- Free-tier cold starts acknowledged; no claim of uptime SLA.

## 12. Testing strategy

- Backend: `pytest` unit + API integration tests (FastAPI `TestClient`), using a
  dedicated **test** database; never touch production data; AI provider mocked.
- Frontend: Vitest + React Testing Library for components/API client.
- Browser E2E (Phase 20): `frontend/e2e/phase20-journey.mjs` runs against a real
  dev server and backend, covers registration through diagnosis/history/
  maintenance/warranty/directory/admin, and fails on console or network errors.
- Live local integration (Phase 20) also exercised CORS preflight/actual headers,
  UTC and ObjectId serialization, pagination bounds, cross-user `404`s, and
  DB-role authorization against a disposable MongoDB.
- Security tests: ownership isolation, admin-only routes, token expiry, password
  hashing, no secrets in bundles, validation boundaries.
- AI tests: timeout, malformed output, provider error, hazard override, blocked
  advice never emitted.
- Tests are not weakened to force green results; failures are reported honestly.

## 13. Decisions & resolved conflicts

| Topic | Decision (authoritative) |
| --- | --- |
| Frontend language | **TypeScript** (per `PROJECT_CONTEXT.md`), not plain JavaScript |
| Repairs | No separate `repairs` collection; repair notes attach to diagnoses |
| Repo root | Shared git root `D:\Web Project`; app lives in `FixQuest_AI/` with project-scoped `.gitignore` |
| Local Mongo | Atlas preferred; local Mongo allowed only for dev/test |
| Auth | JWT access token only in MVP; refresh deferred |

## 14. Non-goals / guardrails

- No destructive DB ops, no collection drops, no destructive migrations.
- No secrets in client bundle or git.
- No fabricated credentials, API responses, test results, or deploy success.
- No fake live features: unavailable integrations show explicit states.
