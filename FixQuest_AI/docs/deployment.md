# FixQuest AI — Deployment, Documentation and Release Guide

> **Status: not deployed from this repository by the Phase 23 work.**
> This guide was written from the code and local checks in this repository. It
> describes the intended Render + Vercel + MongoDB Atlas topology. Every
> deployment step must be executed and verified in the provider dashboards; no
> deploy, custom domain, backup restore, or production smoke test is claimed
> here. Free-tier behavior and provider UI labels can change.

## 1. Topology and repository layout

```
Browser
  └── Vercel (static React/Vite build)
        ├── Firebase Authentication (public web config; ID tokens)
        └── HTTPS API calls ──► Render (FastAPI + Uvicorn)
                                     ├── Firebase Admin SDK
                                     ├── Cloud Firestore (DATA_BACKEND=firestore)
                                     ├── MongoDB Atlas (rollback only)
                                     └── external AI provider (server-side key)
```

FastAPI is the only data gateway: the browser never reads or writes Firestore
directly, and `firestore.rules` denies all client access.

The application lives in `FixQuest_AI/`. The Git root of the working copy is the
parent `D:\Web Project`, so the provider **Root Directory** values below include
`FixQuest_AI/`. If you publish only the `FixQuest_AI` folder as its own
repository, use `backend` and `frontend` instead of `FixQuest_AI/backend` and
`FixQuest_AI/frontend`.

Relevant repository files:

| Path | Purpose |
| --- | --- |
| `backend/app/main.py` | FastAPI app, CORS, middleware, router mounts, startup index creation |
| `backend/app/core/config.py` | Environment settings and production safety guard |
| `backend/app/db/indexes.py` | Idempotent index definitions |
| `backend/.env.example` | Backend environment template (placeholders only) |
| `backend/scripts/seed_demo_technicians.py` | Optional development-only fictional demo data |
| `frontend/.env.example` | Frontend public environment template |
| `frontend/vercel.json` | SPA rewrite for React Router deep links |
| `docs/api-contract.md`, `docs/auth.md`, `docs/ai.md`, `docs/security-audit.md` | Contracts and audits |

## 2. Prerequisites

- Git, Python **3.13** (verified locally with 3.13.14), Node.js **20.19+,
  22.12+, or 24+** (verified locally with 24.14.0), and npm.
- A MongoDB Atlas account (or a local MongoDB instance for development only).
- A Render account and a Vercel account.
- An AI provider key and OpenAI-compatible base URL if AI diagnosis is wanted.
  The backend still starts and safety-only behavior remains available without a
  key; normal AI diagnosis returns `503 AI_UNAVAILABLE` instead of fabricating a
  result.
- A Git repository containing this project. Do not commit `.env` files, dumps,
  credentials, tokens, or personal data.

## 3. Local development setup

### 3.1 Backend

From `FixQuest_AI/backend/` in PowerShell:

```powershell
if (-not (Test-Path ".venv")) { python -m venv .venv }
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
pip install -r requirements-dev.txt
Copy-Item .env.example .env
```

Edit `backend/.env` with local values. Never commit it. For local development you
may point `MONGODB_URI` at a disposable local database or an Atlas development
database. Keep development and production credentials separate.

Start the API:

```powershell
uvicorn app.main:app --reload
```

Local URLs:

- API root: `http://127.0.0.1:8000`
- Liveness: `http://127.0.0.1:8000/api/v1/health`
- Readiness: `http://127.0.0.1:8000/api/v1/health/ready`
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

The API starts without MongoDB; readiness reports
`{"status":"degraded","database":"not_configured"}` until `MONGODB_URI` is set and
reachable.

### 3.2 Frontend

From `FixQuest_AI/frontend/`:

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

The dev server is fixed to `http://localhost:5173`. `VITE_API_BASE_URL` defaults
to `http://127.0.0.1:8000/api`; set it in `frontend/.env` only if your API is
elsewhere. Only public values belong in `VITE_*` variables.

### 3.3 Local checks

From `FixQuest_AI/backend/`:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m compileall -q app tests
```

From `FixQuest_AI/frontend/`:

```powershell
npm run typecheck
npm run test -- --run
npm run build
```

Browser E2E is optional and needs a disposable backend/database plus an installed
browser; see `frontend/README.md`. Do not point E2E at production.

## 4. Environment variables

### 4.1 Backend (Render dashboard; never in Git)

| Name | Required in production | Secret | Notes |
| --- | --- | --- | --- |
| `APP_NAME` | No | No | Defaults to `FixQuest AI`. |
| `ENVIRONMENT` | Yes | No | Must be `production` (or `prod`) in a real deployment. This enables the fail-fast guard. |
| `SECRET_KEY` | Yes | **Yes** | At least 32 characters, not a placeholder. Generate with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Changing it invalidates all issued access tokens. |
| `JWT_ALGORITHM` | No | No | Defaults to `HS256`. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | No | Defaults to `60`. Short-lived access tokens; there is no refresh token. |
| `AUTH_MODE` | No | No | `legacy` (default), `dual`, or `firebase`. Phase 1 supports all three; application data remains in MongoDB. |
| `FIREBASE_PROJECT_ID` | When `AUTH_MODE` is `dual`/`firebase` or `DATA_BACKEND=firestore` | No | Firebase project ID. Must match the frontend `VITE_FIREBASE_PROJECT_ID` and the service-account project. |
| `FIREBASE_CREDENTIALS_JSON` | When `AUTH_MODE` is `dual`/`firebase` or `DATA_BACKEND=firestore` | **Yes** | Service-account JSON in a secret manager/env var. Never commit it. |
| `FIREBASE_CREDENTIALS_PATH` | Alternative | **Yes** | Absolute path to a service-account JSON file outside the repo. |
| `GOOGLE_APPLICATION_CREDENTIALS` | Alternative | **Yes** | Standard ADC file path. |
| `FIREBASE_AUTH_EMULATOR_HOST` | Development only | No | For example `127.0.0.1:9099`. Refused in production. |
| `FIREBASE_CHECK_REVOKED` | No | No | Defaults to `false`; `true` adds a revocation check per request. |
| `FIREBASE_ENABLE_LEGACY_LINKING` | No | No | Defaults to `true`; allows lazy Firebase linking during dual-mode legacy login. |
| `DATA_BACKEND` | No | No | `mongodb` (default) or `firestore`. `firestore` requires Firebase project + credentials. |
| `FIRESTORE_DATABASE` | No | No | Defaults to `(default)`. |
| `FIRESTORE_EMULATOR_HOST` | Development only | No | For example `127.0.0.1:8080`. Refused in production. |
| `FIRESTORE_CONVERSATION_LIMIT` | No | No | Defaults to `10`; per-account AI conversation cap. |
| `MONGODB_URI` | Yes unless `DATA_BACKEND=firestore` | **Yes** | Atlas connection string including the database user and password. URL-encode special characters in the password. |
| `DATABASE_NAME` | Yes | No | Use `fixquest_ai` for the app database. Production and development should use separate databases. |
| `MONGODB_SERVER_SELECTION_TIMEOUT_MS` | No | No | Defaults to `5000`. |
| `MONGODB_CONNECT_TIMEOUT_MS` | No | No | Defaults to `5000`. |
| `MONGODB_SOCKET_TIMEOUT_MS` | No | No | Defaults to `10000`. |
| `MONGODB_MAX_POOL_SIZE` | No | No | Defaults to `20`; keep within Atlas connection limits. |
| `MONGODB_MIN_POOL_SIZE` | No | No | Defaults to `0`. |
| `AI_PROVIDER` | No | No | Label stored with diagnoses; provider abstraction is configured by the three values below. |
| `AI_API_KEY` | For AI diagnosis | **Yes** | Server-side only. Never expose as `VITE_*`. |
| `AI_MODEL` | For AI diagnosis | No | Model identifier accepted by the provider. |
| `AI_BASE_URL` | No | No | Defaults to an OpenAI-compatible endpoint. |
| `AI_TIMEOUT_SECONDS` | No | No | Defaults to `20`. |
| `AI_MAX_RETRIES` | No | No | Defaults to `2`. |
| `FRONTEND_URL` | Yes | No | Exact deployed frontend origin, for example `https://fixquest-ai.vercel.app`. Comma-separate multiple origins. Do **not** use `*`. No trailing slash or path. |
| `RATE_LIMIT_ENABLED` | No | No | Defaults to `true`. Per-process sliding-window limiter. |
| `RATE_LIMIT_WINDOW_SECONDS` | No | No | Defaults to `60`. |
| `RATE_LIMIT_REQUESTS` | No | No | General API requests per window per client; defaults to `120`. |
| `RATE_LIMIT_AUTH_REQUESTS` | No | No | Login/register/password-change attempts per window; defaults to `10`. |
| `RATE_LIMIT_AI_REQUESTS` | No | No | AI diagnosis/exchange calls per window; defaults to `30`. |
| `TRUST_PROXY_HEADERS` | No | No | Defaults to `false`. Set `true` only behind a trusted proxy that overwrites `X-Forwarded-For`. |
| `SECURITY_HEADERS_ENABLED` | No | No | Defaults to `true`; adds nosniff, frame deny, referrer/permissions policy, no-store, and HTTPS-production HSTS. |
| `LOG_LEVEL` | No | No | `DEBUG`, `INFO`, `WARNING`, or `ERROR`; defaults to `INFO`. |
| `API_V1_PREFIX` | No | No | Defaults to `/api/v1`. Compatibility aliases under `/api` are also mounted. |

Production guard behavior (implemented in `app/core/config.py` and called during
app creation):

- `ENVIRONMENT=production`/`prod` with a placeholder, empty, or shorter-than-32
  character `SECRET_KEY` refuses to start.
- `ENVIRONMENT=production`/`prod` with a wildcard `*` CORS origin refuses to
  start.
- `ENVIRONMENT=production`/`prod` with `AUTH_MODE=dual`/`firebase` requires a
  Firebase project ID and credentials, and refuses `FIREBASE_AUTH_EMULATOR_HOST`.
- `ENVIRONMENT=production`/`prod` with `DATA_BACKEND=firestore` requires
  `FIREBASE_PROJECT_ID` and credentials, and refuses
  `FIRESTORE_EMULATOR_HOST`.
- Development/test may keep convenience defaults, but should still use real
  secrets wherever the environment is reachable by others.

When `DATA_BACKEND=firestore`, deploy the restrictive rules and indexes from the
repository root once per project:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

See `docs/firestore-data-model.md` for the layout, index list, and migration
procedure. The rules deny all direct client access; FastAPI remains the only data
gateway.

### 4.2 Frontend (Vercel dashboard)

| Name | Required | Secret | Notes |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | Yes | No | Public backend base URL including `/api`, for example `https://fixquest-api.onrender.com/api`. The client appends `/v1/...`. No trailing slash. Vite inlines this at **build time**, so redeploy after changing it. |
| `VITE_AUTH_MODE` | No | No | `legacy` (default), `dual`, or `firebase`. Must match the backend auth mode for Firebase sessions. |
| `VITE_FIREBASE_API_KEY` | When Firebase is enabled | No | Public Firebase Web API key. |
| `VITE_FIREBASE_AUTH_DOMAIN` | When Firebase is enabled | No | Public Firebase Auth domain. |
| `VITE_FIREBASE_PROJECT_ID` | When Firebase is enabled | No | Firebase project ID. Must equal backend `FIREBASE_PROJECT_ID`; a mismatch fails ID-token verification (`401`). |
| `VITE_FIREBASE_APP_ID` | When Firebase is enabled | No | Public Firebase Web app ID. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Optional | No | Public sender ID. |
| `VITE_FIREBASE_AUTH_EMULATOR_URL` | Development only | No | For example `http://127.0.0.1:9099`. |

Firebase Web values are public identifiers, not secrets. Service-account JSON,
private keys, and the Admin SDK must stay on the backend.

Do not put JWT secrets, Atlas URIs, AI keys, or any other server secret in
`VITE_*` variables. The production bundle was scanned in Phase 22 and contained
no secret patterns.

## 5. MongoDB Atlas

1. Create a cluster and a database named `fixquest_ai` (or a name of your
   choice; keep development and production separate).
2. Create a dedicated database user for the app. Grant the narrowest role that
   works: a database-specific `readWrite` role on `fixquest_ai`. Do not use an
   Atlas organization/owner account or a cluster-wide administrative user as the
   application connection user.
3. Configure network access. Atlas requires an allow-list entry. If Render's
   outbound IPs are dynamic (for example on a free plan), the broad
   `0.0.0.0/0` entry may be the only practical option; it is also the riskiest.
   Prefer Render static outbound IPs (where available) or a private endpoint, and
   restrict Atlas to those addresses. Review this before exposing the service.
4. Use a `mongodb+srv://...` connection string with TLS (the Atlas default) and
   put it only in the Render `MONGODB_URI` environment variable. URL-encode
   reserved characters in the password.
5. Set `DATABASE_NAME=fixquest_ai` (or your production database name).
6. Start the backend once and confirm the startup log reports
   `MongoDB connected; indexes ensured: ...`. Index creation is idempotent and
   never drops collections or data. No separate migration step is required.
   Readiness at `/api/v1/health/ready` should then return
   `{"status":"ok","database":"ok"}`.
7. Backups:
   - Atlas automated backups/snapshots depend on the cluster tier. Free tiers may
     not include continuous backups; verify the current plan in Atlas.
   - For any tier without managed backups, schedule an encrypted `mongodump`
     outside the repository and test a restore into a disposable database. A dump
     contains user data and must never be committed.
   - Retention, encryption, and restore drills are deployment responsibilities.
     No backup or restore was performed in this phase.

Example of a local logical backup command (PowerShell; do not paste real
credentials into source files or shell history on a shared machine):

```powershell
mongodump --uri="$env:MONGODB_URI" --db=fixquest_ai --archive="fixquest-$(Get-Date -Format yyyyMMdd-HHmm).archive" --gzip
```

## 6. Render backend deployment

Create a **Web Service** (not a static site) from the Git repository.

| Setting | Value |
| --- | --- |
| Root Directory | `FixQuest_AI/backend` (or `backend` if the repo root is `FixQuest_AI`) |
| Runtime | Python 3 |
| Build Command | `pip install --upgrade pip && pip install -r requirements.txt` |
| Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Health Check Path | `/api/v1/health` |
| Python version | Set `PYTHON_VERSION=3.13.14` (or the latest available 3.13 patch) if the default differs |

Notes:

- Do **not** use `--reload` in production.
- Add the environment variables from section 4.1 in the Render dashboard. Mark
  secrets as secret values where Render offers that option.
- `FRONTEND_URL` must be the final frontend origin. CORS allows only those
  origins; wildcard origins are rejected at startup in production.
- Use the liveness endpoint `/api/v1/health` for the platform health check so a
  temporary database outage does not cause an endless restart loop. Monitor the
  readiness endpoint `/api/v1/health/ready` separately and alert on `503`.
- On startup, if `MONGODB_URI` is set, the app pings MongoDB and creates indexes
  idempotently. If MongoDB is temporarily unreachable, the API still starts and
  readiness reports `unavailable`; fix connectivity rather than expecting a
  crash loop.
- Free plans may sleep and cold-start. This is an availability limitation, not a
  guarantee of uptime.
- A per-process sliding-window rate limiter now protects auth, AI, and general
  API traffic. It is not distributed: multiple Render instances each keep their
  own counters, so a shared store (for example Redis) is still recommended for a
  globally consistent limit.
- API documentation is currently served at `/docs`, `/redoc`, and
  `/openapi.json`. FastAPI exposes these by default in all environments. If you
  do not want public API docs in production, that requires a code change and was
  not implemented in this phase.

After the first successful deploy, record the service URL, for example
`https://fixquest-api.onrender.com`.

## 7. Vercel frontend deployment

Create a **New Project** from the same Git repository.

| Setting | Value |
| --- | --- |
| Root Directory | `FixQuest_AI/frontend` (or `frontend` if the repo root is `FixQuest_AI`) |
| Framework Preset | Vite |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js version | Node 22 or 24 (must satisfy `^20.19.0 || ^22.12.0 || >=24.0.0`) |

Add `VITE_API_BASE_URL=https://<your-render-service>/api` for the Production
environment (and for Preview if previews should call a backend). Because Vite
inlines environment variables during the build, changing this value requires a
new deployment.

`frontend/vercel.json` contains a rewrite of all non-file paths to
`index.html`, so React Router routes such as `/app/warranties/<id>` work on a
hard refresh or direct link. Without that rewrite, Vercel would return a 404 for
deep links.

After Vercel gives you the production origin:

1. Set Render's `FRONTEND_URL` to that exact origin, e.g.
   `https://fixquest-ai.vercel.app` (no trailing slash, no wildcard).
2. Redeploy/restart the Render service so the new CORS setting takes effect.
3. If you use Vercel preview deployments, their origins are different. Add a
   specific preview origin temporarily or use a stable preview domain; do not
   weaken production CORS with `*`.

The frontend is otherwise static; it has no server secrets.

## 8. Deployment order and smoke checks

Recommended order:

1. Atlas cluster, database, least-privilege user, network access.
2. Render backend with all environment variables.
3. Verify backend health and readiness.
4. Vercel frontend with `VITE_API_BASE_URL`.
5. Set the final Vercel origin in Render `FRONTEND_URL`; redeploy backend.
6. Run the browser smoke script below.

Command-line checks (replace placeholders; these were **not** executed against a
deployed instance in this phase):

```bash
curl -i https://<backend>/api/v1/health
# expect 200 and a JSON health payload

curl -i https://<backend>/api/v1/health/ready
# expect 200 {"status":"ok","database":"ok"} once Atlas is reachable

curl -i -X OPTIONS https://<backend>/api/v1/auth/login \
  -H "Origin: https://<frontend>" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type"
# expect access-control-allow-origin: https://<frontend>
# and no wildcard origin
```

Browser smoke test:

1. Open the Vercel URL and register a new fictional account.
2. Sign in, confirm the dashboard loads without console/network errors.
3. Create a fictional appliance, then open its detail page.
4. Run a diagnosis. If no AI key is configured, verify the honest
   `AI_UNAVAILABLE` state rather than a fabricated result. A hazardous symptom
   should produce deterministic safety-only guidance.
5. Create a maintenance task and a warranty with fictional data.
6. Open the technician directory; verify demo entries are labeled fictional.
7. Sign out and hard-refresh a deep link such as `/app/appliances` to confirm the
   SPA rewrite and route guard work.
8. If an admin account is needed, promote a fictional demo user manually in the
   database (section 10) and verify `/app/admin` loads; never promote a real user
   as a shortcut.

## 9. Release checklist

Before deploying:

- [ ] `backend/.env` and `frontend/.env` are absent from Git; only `.env.example`
      templates are tracked.
- [ ] `git status` shows no keys, tokens, dumps, archives, database files, or
      personal data staged.
- [ ] Backend tests, `compileall`, frontend typecheck/tests/build pass locally.
- [ ] `npm audit --omit=dev` and `pip check` have been reviewed (Phase 22 results:
      no known issues; re-run at release time).
- [ ] The production `SECRET_KEY` is strong and stored only in Render.
- [ ] `ENVIRONMENT=production` is set.
- [ ] `FRONTEND_URL` is the exact production origin, with no wildcard.
- [ ] Atlas has a dedicated least-privilege user and reviewed network access.
- [ ] Backups or a dump schedule exist, and a restore path is understood.
- [ ] `VITE_API_BASE_URL` points at the Render API and ends in `/api`.
- [ ] No secrets exist in `VITE_*` variables.
- [ ] Firebase project created; Email/Password enabled; Vercel/Render domains
      authorized in Firebase Authentication.
- [ ] `FIREBASE_PROJECT_ID` and service-account credentials are set on Render
      (secret manager); no service-account file is in Git.
- [ ] `VITE_AUTH_MODE` matches the backend `AUTH_MODE`; all public
      `VITE_FIREBASE_*` values are set on Vercel.
- [ ] `DATA_BACKEND` is the intended backend; if `firestore`, the rules and
      indexes are deployed and `MONGODB_URI` is either unset or kept as rollback.
- [ ] `RATE_LIMIT_ENABLED=true`; `TRUST_PROXY_HEADERS` reflects the actual proxy
      setup (never `true` when clients can reach Render directly).
- [ ] `FRONTEND_URL` lists only real frontend origins (no wildcard).
- [ ] A migration dry run report has been reviewed before any data cutover.

After deploying:

- [ ] Liveness and readiness return the expected responses.
- [ ] CORS preflight from the production origin succeeds; wildcard is absent.
- [ ] Startup logs show index initialization.
- [ ] Browser smoke test passes.
- [ ] API docs exposure is acceptable, or a follow-up is recorded.
- [ ] Logs contain no credentials, tokens, or full request bodies.
- [ ] Free-tier cold-start behavior is understood by the demo audience.

Rollback:

- Render keeps previous deploys; roll back to the last known good deploy and
  restart.
- Vercel supports instant rollback to a previous deployment.
- Restore database data only from a verified backup, into a disposable database
  first if possible. Never run the test suite against production, and never drop
  collections as part of a release.

## 10. Optional demo data (development/demo only)

The technician seeder writes **clearly fictional**, `is_demo=true` records with a
fictional-notice label. It is idempotent and does not fabricate verification,
availability, certification, or pricing.

From `FixQuest_AI/backend/` with a disposable/demo database configured:

```powershell
.\.venv\Scripts\python.exe scripts\seed_demo_technicians.py --yes
```

The script prints the target database name before writing. Do not run it against
a production database unless fictional demo technicians are intentionally wanted.
The `--yes` flag is a deliberate confirmation.

There is no application endpoint for creating the first admin. For a local or
demo environment only, promote an already-registered fictional account in Atlas
Data Explorer or `mongosh`:

```javascript
// Demo/development database only. Replace the email with the fictional demo user.
db.users.updateOne(
  { email: "demo-admin@example.com" },
  { $set: { role: "admin" } },
);
```

The backend re-reads the role from MongoDB on every protected request, so the
change takes effect without trusting a token claim. Do not promote real users or
ship seeded credentials.

Demo script for a reviewer:

1. Register `demo-member@example.com` with a fictional password, then sign in.
2. Add a fictional appliance such as "Demo Living Room AC" (brand/model are
   fictional).
3. Run a normal symptom diagnosis and a hazardous symptom (for example smoke)
   diagnosis; compare the two safety presentations.
4. Record feedback on the saved diagnosis.
5. Add a maintenance task due soon and mark it complete.
6. Add a warranty with fictional provider/policy data; confirm documents are
   metadata-only and uploads are unavailable.
7. Browse the technician directory; point out the fictional labels and lack of
   booking/pricing.
8. If using the admin demo, register a second fictional account, promote it as
   above, and review stats/users/feedback/technicians/audit logs.
9. Sign out and confirm a protected deep link redirects to login.

## 11. API and project documentation

- Interactive API docs: `/docs` (Swagger UI), `/redoc` (ReDoc), and
  `/openapi.json` from the running backend.
- Contracts and architecture: `docs/api-contract.md`, `docs/architecture.md`,
  `docs/data-model.md`.
- Auth/session trade-offs: `docs/auth.md`.
- AI behavior and safety: `docs/ai.md`.
- Security/accessibility audit and limitations: `docs/security-audit.md`.
- Backend/frontend setup details: `backend/README.md`, `frontend/README.md`.

## 12. Known limitations and not-performed work

- **No deployment was performed or verified in Phase 23.** No Render service,
  Vercel project, custom domain, Atlas cluster, or production smoke test is
  claimed.
- No CI/CD pipeline is configured; releases are manual.
- Rate limiting is implemented per process (`RATE_LIMIT_*`); a multi-instance
  deployment still needs a shared store or proxy-level protection for a global
  limit.
- No refresh-token endpoint or server-side token revocation for legacy JWTs.
  Firebase mode restores its session after a reload via the Firebase SDK, but
  legacy JWT sessions remain memory-only; a captured token remains valid until
  expiry.
- No file uploads. Warranty documents are metadata only.
- No email, push, or SMS reminders; maintenance due indicators are in-app only.
- AI diagnosis needs a configured provider key. Missing provider/timeout returns
  `503 AI_UNAVAILABLE`; hazardous input can still return deterministic
  safety-only guidance.
- Atlas backup/restore, least-privilege verification, and network-lockdown were
  not executed. Free tiers may lack managed backups and may sleep/cold-start.
- API docs are public by default in the current code.
- No load, penetration, or formal accessibility certification testing was
  performed. See `docs/security-audit.md` for the Phase 22 scope and gaps.
- No production data migration or destructive operation is required or
  supported. Index creation is idempotent and never drops data.
