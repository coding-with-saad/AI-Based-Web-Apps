# FixQuest AI — Phase 9 Deployment Guide

**Date:** 2026-12-25  
**Status:** Deployment-ready documentation. **No Firebase project was created,
no rules/indexes were deployed, no Render or Vercel service was deployed, no
data migration was run, and no production smoke test was executed from this
repository.** Every step below is a manual operator action to be performed only
with approval and real credentials kept in the provider dashboards.

This is the authoritative end-to-end deployment guide for the target
architecture. For every variable and its required status, see
`docs/PRODUCTION_ENV_REFERENCE.md`.

## 1. Target architecture and ownership

```text
Browser (React 19 + Vite SPA on Vercel)
  |-- Firebase Web SDK (public config) --> Firebase Authentication
  `-- HTTPS + Bearer token ------------> FastAPI on Render
                                            |-- Firebase Admin SDK
                                            |     |-- verify Firebase ID tokens
                                            |     `-- Cloud Firestore (DATA_BACKEND=firestore)
                                            |-- MongoDB (rollback only)
                                            `-- External AI provider (server-side key)
```

- **FastAPI is the only data gateway.** The browser never reads or writes
  Firestore directly. `firestore.rules` denies all direct client access; the
  Admin SDK bypasses rules, so authorization is enforced in backend code.
- **Vercel** serves the static Vite build from `frontend/dist` with an SPA
  rewrite in `frontend/vercel.json`.
- **Render** runs Uvicorn/FastAPI, verifies tokens, enforces ownership and admin
  roles, calls the AI provider, and reads/writes Firestore or MongoDB.
- **Firebase** provides Email/Password Authentication and Firestore.
- **MongoDB Atlas** is only needed while using `DATA_BACKEND=mongodb` or as the
  rollback store before a verified cutover.

Repository note: this working copy is inside a Git root at `D:\Web Project`, with
the project under `FixQuest_AI/`. Provider Root Directories below therefore use
`FixQuest_AI/backend` and `FixQuest_AI/frontend`. If you publish only the
`FixQuest_AI` folder as the repository root, use `backend` and `frontend`.

## 2. Manual action checklist

Complete these in order. Check a box only after the action succeeds.

- [ ] Back up any MongoDB data and confirm a restore path exists.
- [ ] Create/select the Firebase project; enable Email/Password.
- [ ] Create the Firestore Native database; note its database ID.
- [ ] Register the Firebase Web app; collect public Web config.
- [ ] Generate a service-account key; store it only in Render secrets.
- [ ] Add the final Vercel domain to Firebase Authentication authorized domains.
- [ ] Deploy `firestore.rules` and `firestore.indexes.json` to the Firebase project.
- [ ] Create the Render Web Service; add backend env vars and secrets.
- [ ] Confirm Render liveness and readiness.
- [ ] Create the Vercel project; add frontend env vars; deploy.
- [ ] Set Render `FRONTEND_URL` to the exact Vercel origin; redeploy/restart.
- [ ] Run the post-deployment checks in Section 10.
- [ ] Complete a dry run and reviewed migration before switching production data
      to Firestore (Section 11).

Do not promote real users as test administrators or paste credentials into
documentation, chat, screenshots, or Git.

## 3. Pre-deployment checks (local)

Run from `backend/` with the project virtual environment:

```powershell
.\.venv\Scripts\python.exe -m compileall -q app tests
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m pip check
```

Run from `frontend/`:

```powershell
npm ci
npm run typecheck
npm test -- --run
npm run build
```

Expected baseline on 2026-12-25:

- Backend: **313 passed**, 1 pre-existing Starlette deprecation warning;
  `compileall` passed; `pip check` reported no broken requirements.
- Frontend: typecheck clean; **119 tests across 19 files passed**; production
  build succeeded with main bundle `425.91 KB` (`131.94 KB` gzip).

Secret hygiene checks from the project root:

```powershell
git status --short
git ls-files | Select-String -Pattern '(^|/)\.env($|\.)|service-account|firebase-adminsdk|\.(pem|key|p12|pfx|dump|archive)$'
```

Only `backend/.env.example` and `frontend/.env.example` should appear as
environment templates. Untracked local `.env` files are expected locally and
must not be added. Never commit `.env`, service-account JSON, dumps, or keys.

## 4. Firebase preparation (manual, not executed)

### 4.1 Create the project and enable services

1. Open <https://console.firebase.google.com> and create/select the project.
   Record the **Project ID** (not the display name).
2. **Build → Authentication → Get started → Sign-in method → Email/Password**:
   enable it and save. Do not enable anonymous/phone for this application.
3. **Build → Firestore Database → Create database → Native mode**: choose a
   region near Render and create the database. Use `(default)` unless you
   intentionally created a named database and will set `FIRESTORE_DATABASE`.
4. **Authentication → Settings → Authorized domains**: add the final Vercel
   production domain (for example `<project>.vercel.app` or the custom domain)
   and any intentional preview/development domains. Keep `localhost` only for
   local development. Wildcards are not a substitute for listing real domains.
5. **Project settings → General → Your apps → Web (`</>`)**: register a Web app.
   Collect the public values:
   - `apiKey` → `VITE_FIREBASE_API_KEY`
   - `authDomain` → `VITE_FIREBASE_AUTH_DOMAIN`
   - `projectId` → `VITE_FIREBASE_PROJECT_ID` (must equal backend
     `FIREBASE_PROJECT_ID`)
   - `appId` → `VITE_FIREBASE_APP_ID`
   - `messagingSenderId` (optional) → `VITE_FIREBASE_MESSAGING_SENDER_ID`

Skip Firebase Hosting; the frontend is hosted on Vercel.

### 4.2 Service-account credential

1. **Project settings → Service accounts → Generate new private key**.
2. Download the JSON once. Store it in a secret manager or outside the
   repository for local use. Never commit it or paste it into chat/docs.
3. For Render, paste the complete JSON as the secret value
   `FIREBASE_CREDENTIALS_JSON` (single-line JSON with escaped `\n` in
   `private_key`, or valid JSON preserved by Render's secret editor).
4. Alternative credential sources (choose one):
   - `FIREBASE_CREDENTIALS_PATH`: absolute path to the JSON file (local/VM only;
     not suitable for Render's ephemeral filesystem).
   - `GOOGLE_APPLICATION_CREDENTIALS`: standard ADC file path.
5. Ensure the service account has the permissions required for Firebase
   Authentication Admin operations and Cloud Firestore access. Use the
   Firebase-generated service account and grant only the roles needed by the
   project; do not grant broad organization/owner roles.

Credential precedence in the backend is:
`FIREBASE_CREDENTIALS_JSON` → `FIREBASE_CREDENTIALS_PATH` →
`GOOGLE_APPLICATION_CREDENTIALS` → Auth emulator (development only).

### 4.3 Deploy Firestore rules and indexes

The repository root contains `firebase.json`, `firestore.rules`, and
`firestore.indexes.json`. There is no `.firebaserc`, so pass `--project`
explicitly. Install/login to the Firebase CLI if needed; do not put credentials
in the repository.

From the project root (`D:\Web Project\FixQuest_AI`, or the repository root on
your machine):

```powershell
firebase login
firebase deploy --only firestore:rules,firestore:indexes --project <firebase-project-id>
```

What this deploys:

- `firestore.rules`: denies every direct client read/write (`allow read, write:
  if false`). This is intentional because only the backend Admin SDK accesses
  Firestore.
- `firestore.indexes.json`: 21 composite indexes for the repository queries
  (users, appliances, diagnoses, maintenance tasks, warranties, technicians,
  feedback, audit logs). Single-field indexes are automatic.

Verify:

```powershell
firebase projects:list
```

Then check in the Firebase console that the composite indexes exist and finish
building (status enabled). If a query later fails with Firestore
`FAILED_PRECONDITION`, use the console link in the error to identify the missing
index; the declarative index file should already cover the shipped queries.

**Not performed in Phase 9:** no Firebase project, service account, rules, or
index deployment exists as a result of this repository work.

## 5. Render backend deployment (manual, not executed)

Create a **Web Service** from the Git repository.

| Setting | Value |
| --- | --- |
| Root Directory | `FixQuest_AI/backend` (or `backend` if the project is the repo root) |
| Runtime | Python 3 |
| `PYTHON_VERSION` | `3.13.14` (or the latest compatible 3.13 patch) |
| Build Command | `pip install --upgrade pip && pip install -r requirements.txt` |
| Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Health Check Path | `/api/v1/health` |

Do not use `--reload` in production. Bind to `0.0.0.0` and the injected `$PORT`.

### 5.1 Environment variables

Add variables in the Render dashboard. Use secret values for secrets. The
complete list is in `docs/PRODUCTION_ENV_REFERENCE.md`.

Minimum target configuration for the Firebase Auth + Firestore topology:

```env
ENVIRONMENT=production
APP_NAME=FixQuest AI
SECRET_KEY=<at-least-32-character-random-secret>
FRONTEND_URL=https://<vercel-production-domain>
LOG_LEVEL=INFO

AUTH_MODE=dual
DATA_BACKEND=firestore
FIREBASE_PROJECT_ID=<firebase-project-id>
FIREBASE_CREDENTIALS_JSON=<service-account-json-secret>
FIREBASE_CHECK_REVOKED=false
FIREBASE_ENABLE_LEGACY_LINKING=true
FIRESTORE_DATABASE=(default)
FIRESTORE_CONVERSATION_LIMIT=10

TRUST_PROXY_HEADERS=true
RATE_LIMIT_ENABLED=true
SECURITY_HEADERS_ENABLED=true

AI_PROVIDER=openai_compatible
AI_API_KEY=<provider-key-secret>
AI_MODEL=<provider-model-id>
AI_BASE_URL=https://api.openai.com/v1
AI_TIMEOUT_SECONDS=20
AI_MAX_RETRIES=2
```

Notes:

- `FRONTEND_URL` must be the exact Vercel origin, with no trailing slash, path,
  or wildcard. Multiple origins are comma-separated. Set it after Vercel assigns
  the final production domain, then redeploy or restart Render.
- Use `AUTH_MODE=dual` while existing legacy accounts still need to sign in and
  be linked, or `firebase` once all accounts are migrated. Set Vercel
  `VITE_AUTH_MODE` to the same value.
- `SECRET_KEY` is still required by the production guard even when
  `AUTH_MODE=firebase`.
- `TRUST_PROXY_HEADERS=true` is recommended on Render because Render fronts the
  service and sets `X-Forwarded-For`. Never enable it when clients can reach the
  process directly.
- If `DATA_BACKEND=mongodb` (rollback/current default), provide
  `MONGODB_URI` and `DATABASE_NAME`, and set `AUTH_MODE` accordingly. The legacy
  path does not require Firebase Admin credentials.
- `FIREBASE_AUTH_EMULATOR_HOST`, `FIRESTORE_EMULATOR_HOST`, and
  `VITE_FIREBASE_AUTH_EMULATOR_URL` must be empty in production.
- Do not set `VITE_*` variables on Render.

### 5.2 Production guard behavior

At import/startup, the app validates:

- `AUTH_MODE` is `legacy`, `dual`, or `firebase`; `DATA_BACKEND` is `mongodb` or
  `firestore`.
- With `ENVIRONMENT=production` (or `prod`):
  - `SECRET_KEY` is at least 32 characters and not a known placeholder.
  - `FRONTEND_URL` contains no `*` origin.
  - `DATA_BACKEND=firestore` requires `FIREBASE_PROJECT_ID` and credentials and
    rejects `FIRESTORE_EMULATOR_HOST`.
  - `AUTH_MODE=dual`/`firebase` requires `FIREBASE_PROJECT_ID` and credentials
    and rejects `FIREBASE_AUTH_EMULATOR_HOST`.

The API deliberately starts even if MongoDB/Firestore is temporarily unreachable;
`/api/v1/health` stays live and `/api/v1/health/ready` reports `503` until the
configured datastore is reachable. If the production guard raises, fix the named
configuration rather than bypassing it.

### 5.3 Logging, errors, and middleware

- Logs are single-line JSON with a fixed field whitelist; request bodies, query
  strings, tokens, credentials, and tracebacks are not serialized.
- Failures use `{"error":{"code","message","details?"},"request_id"}` and every
  response carries `X-Request-ID`.
- Security headers include nosniff, frame deny, referrer/permissions policy,
  no-store, and HSTS on HTTPS production requests.
- CORS allows only `FRONTEND_URL` origins, `Authorization`/`Content-Type`
  headers, and the documented HTTP methods, with credentials disabled.
- Rate limits are per process (`auth` 10/min, AI 30/min, general 120/min by
  default). Multi-instance deployments need a shared store or proxy-level
  limiting for a global limit.

## 6. Vercel frontend deployment (manual, not executed)

Create a **New Project** from the same Git repository.

| Setting | Value |
| --- | --- |
| Root Directory | `FixQuest_AI/frontend` (or `frontend` if the project is the repo root) |
| Framework Preset | Vite |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js Version | Node 22 or 24 (verified locally on Node `24.14.0`) |

Production environment variables (public values only):

```env
VITE_API_BASE_URL=https://<render-service>.onrender.com/api
VITE_AUTH_MODE=dual
VITE_FIREBASE_API_KEY=<public-web-api-key>
VITE_FIREBASE_AUTH_DOMAIN=<firebase-project-id>.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=<firebase-project-id>
VITE_FIREBASE_APP_ID=<public-web-app-id>
VITE_FIREBASE_MESSAGING_SENDER_ID=<public-sender-id>
```

Rules and notes:

- `VITE_API_BASE_URL` must end in `/api` (no trailing slash). The typed client
  appends `/v1/...`; the backend canonical mount is `/api/v1`.
- Do not leave `VITE_API_BASE_URL` unset in production. The source fallback
  `http://127.0.0.1:8000/api` is for local development only.
- `VITE_AUTH_MODE` must equal the backend `AUTH_MODE`. `VITE_FIREBASE_PROJECT_ID`
  must equal backend `FIREBASE_PROJECT_ID` and the service-account project.
- Vite inlines `VITE_*` values during the build; changing any value requires a
  new Vercel deployment.
- Never put `SECRET_KEY`, `FIREBASE_CREDENTIALS_JSON`, `MONGODB_URI`, or
  `AI_API_KEY` in Vercel or any `VITE_*` variable.
- `frontend/vercel.json` rewrites non-file routes to `/index.html`, so React
  Router deep links such as `/app/warranties/<id>` survive a hard refresh.

After Vercel assigns the production URL:

1. Set Render `FRONTEND_URL=https://<vercel-production-domain>` exactly.
2. Redeploy or restart the Render service so CORS picks up the new origin.
3. If you use Vercel preview deployments, add each intentional preview origin
   to `FRONTEND_URL` and to Firebase Authentication authorized domains. Do not
   use `*`.
4. Re-check CORS preflight from the production origin (Section 10).

## 7. CORS, domains, and project-ID alignment

| Setting | Where | Required behavior |
| --- | --- | --- |
| `FRONTEND_URL` | Render backend | Exact frontend origin(s), comma-separated, no trailing slash/path/wildcard |
| Authorized domains | Firebase Authentication settings | Exact Vercel production domain and intentional preview/localhost domains |
| `FIREBASE_PROJECT_ID` | Render backend | Matches service-account JSON, Firebase Web `projectId`, and Vercel `VITE_FIREBASE_PROJECT_ID` |
| `VITE_API_BASE_URL` | Vercel build env | Deployed HTTPS Render URL ending in `/api` |
| `VITE_AUTH_MODE` / `AUTH_MODE` | Vercel / Render | Must match (`dual` during transition, `firebase` after migration) |

CORS is enforced by FastAPI from `FRONTEND_URL`; Firebase authorized domains
control Firebase Authentication Web operations independently. Both are required.
A missing authorized domain can block sign-in/password reset even when CORS is
correct; a wrong CORS origin blocks API calls even when Firebase login succeeds.

## 8. AI provider configuration

Set `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL`,
`AI_TIMEOUT_SECONDS`, and `AI_MAX_RETRIES` on Render only. The provider must
accept OpenAI-compatible `POST {AI_BASE_URL}/chat/completions` JSON-object
responses.

If the provider is missing, times out, returns malformed/unsafe output, or
errors, ordinary diagnoses return `503 AI_UNAVAILABLE` and nothing is invented.
Hazardous symptom input can still return a clearly labeled deterministic
safety-only response (`ai_generated=false`). Test both normal and hazardous
paths after deployment if an AI key is configured.

## 9. Deployment order

1. Complete local verification (Section 3).
2. Create the Firebase project, enable Email/Password, create Firestore, and
   register the Web app (Section 4.1).
3. Deploy rules and indexes (Section 4.3).
4. Create the Render Web Service with backend variables and service-account
   credential (Section 5).
5. Verify Render liveness and readiness (Section 10.1).
6. Create the Vercel project with frontend variables and deploy (Section 6).
7. Set Render `FRONTEND_URL` to the exact Vercel origin; redeploy/restart Render.
8. Run post-deployment checks and the browser smoke test (Section 10).
9. Only after a reviewed backup, dry run, and approval, migrate data and switch
   production `DATA_BACKEND`/`AUTH_MODE` as planned (Section 11).

## 10. Post-deployment testing

Replace placeholders with real deployed URLs. These commands were not executed
against a deployed service in Phase 9.

### 10.1 Health and CORS commands

```bash
curl -i https://<render-service>.onrender.com/api/v1/health
# Expect 200, status "ok", version, and UTC time.

curl -i https://<render-service>.onrender.com/api/v1/health/ready
# Expect 200 and:
#   DATA_BACKEND=firestore -> {"status":"ok","database":"firestore","auth":"ok"}
#   DATA_BACKEND=mongodb   -> {"status":"ok","database":"ok", ...}
# Expect 503 with a generic degraded body if the datastore is unreachable or
# not configured; no credentials or exception text should appear.

curl -i -X OPTIONS https://<render-service>.onrender.com/api/v1/auth/login \
  -H "Origin: https://<vercel-production-domain>" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type,authorization"
# Expect 200/204 with access-control-allow-origin equal to the exact frontend
# origin. There must be no wildcard origin.
```

Also verify a disallowed origin does not receive an
`access-control-allow-origin` header.

### 10.2 Browser smoke test

Use fictional data only. Keep the browser console open and confirm there are no
uncaught errors or failed network requests.

1. Open the Vercel URL; confirm the landing page renders.
2. Register a new fictional account; confirm sign-in succeeds.
3. Refresh the page in Firebase/dual mode and confirm the session is restored.
4. Open the dashboard; confirm counts and empty states are real, not invented.
5. Add a fictional appliance (name, category, optional details); search/filter
   the list; open its detail page; edit it; retire and restore it.
6. Run a normal diagnosis (for example a cooling problem); verify summary,
   possible causes with likelihood labels, safe checks, urgency, warnings, next
   steps, and disclaimer. If AI is not configured, verify the honest
   `AI_UNAVAILABLE` message.
7. Run a hazardous diagnosis (for example `smoke` or `gas smell`); verify the
   deterministic safety-only escalation, warnings, and professional-help flag.
8. Open the saved diagnosis and submit feedback once; verify a duplicate is
   prevented.
9. Start an AI conversation, send a follow-up, confirm the saved diagnosis link,
   and delete the conversation. Confirm only the latest 10 are retained.
10. Create a maintenance task due within 7 days; complete it; for a recurring
    task confirm the next pending occurrence; test skip/reopen and snooze.
11. Create a warranty expiring within 30 days; confirm `expiring_soon` status
    and that document fields are metadata only (no upload).
12. Open Notifications; confirm in-app reminders appear for eligible records,
    mark one read, and mark all read. Confirm no email/SMS/push is claimed.
13. Open Technicians; confirm published entries, search/filter, demo/fictional
    labels, and no booking/pricing claims.
14. Sign out; open a protected deep link such as `/app/appliances` directly and
    confirm the SPA rewrite plus login redirect work. After signing in, confirm
    the requested page loads.
15. With a second fictional account, confirm the first account's appliance or
    diagnosis is not visible and returns not-found behavior.
16. For admin verification, use a dedicated fictional admin account promoted
    only in a demo/staging database. Confirm `/app/admin` loads stats, users,
    feedback review, technician management, and audit logs. Confirm a normal
    user gets `403`/forbidden and a demo account cannot enter admin even if its
    stored role is tampered with.

### 10.3 Optional API smoke (with a fictional Firebase user)

Register/sign in through the deployed frontend first, then use the browser
network tab or a temporary local shell variable for the ID token. Do not print
tokens into logs or shared screenshots.

```bash
curl -i https://<render-service>.onrender.com/api/v1/auth/me \
  -H "Authorization: Bearer <fictional-user-token>"
# Expect 200 and the fictional profile without password_hash.

curl -i "https://<render-service>.onrender.com/api/v1/appliances?page=1&page_size=20" \
  -H "Authorization: Bearer <fictional-user-token>"
# Expect 200 with a Page envelope containing only that user's records.
```

## 11. Data migration and cutover (not performed)

The repository has a copy tool at `backend/scripts/migrate_to_firestore.py` and
a migration guide at `docs/firebase-migration.md`. No migration was run against
real data in any phase.

Before switching production traffic to Firestore:

1. Back up MongoDB and verify the backup can be restored to a disposable
   database.
2. Configure `MONGODB_URI`, `DATABASE_NAME`, `FIREBASE_PROJECT_ID`,
   `FIREBASE_CREDENTIALS_JSON`, and `FIRESTORE_DATABASE` in a staging/local
   environment.
3. Run the migration dry run from `backend/` (reads both sides, writes nothing):

   ```powershell
   .\.venv\Scripts\python.exe scripts\migrate_to_firestore.py
   ```

4. Review the per-collection counts, conflicts, skipped records, and errors.
5. Apply to staging with a report file (outside Git if it contains identifiers):

   ```powershell
   .\.venv\Scripts\python.exe scripts\migrate_to_firestore.py --apply --report <path-outside-repo>/migration-report.json
   ```

6. Spot-check each collection and API behavior in staging. Do not use
   `--overwrite` unless conflicting destination documents were reviewed.
7. Only with approval, apply to production, then set `DATA_BACKEND=firestore`
   and the approved `AUTH_MODE` on Render, matching `VITE_AUTH_MODE` on Vercel.
8. Keep MongoDB and the backup as rollback until the cutover is verified.

The migration tool is non-destructive and idempotent. Never drop collections or
indexes as part of a release.

## 12. Rollback

### 12.1 Application rollback

- **Render:** redeploy the previous successful deploy from the Render dashboard.
- **Vercel:** use Instant Rollback to the previous successful deployment.
- Changing env vars requires a redeploy/restart for Render and a new Vercel
  build for `VITE_*` changes.

### 12.2 Configuration/data rollback

- Pre-cutover / rollback to the legacy store: set Render `DATA_BACKEND=mongodb`,
  `AUTH_MODE=dual` (so both legacy accounts and Firebase tokens work), and
  provide `MONGODB_URI`/`DATABASE_NAME`; set Vercel `VITE_AUTH_MODE=dual` and
  redeploy both services. Keep `FRONTEND_URL` and Firebase values valid.
- Records written only to Firestore after a cutover are **not** automatically
  present in MongoDB. Roll back only with a verified backup/restore plan, and
  test the restore in a disposable database first.
- Roll back `SECRET_KEY` only with awareness that changing it invalidates all
  legacy JWTs. Firebase ID tokens remain verified by Firebase under the same
  project.
- Do not delete Firestore collections, indexes, or MongoDB data as a rollback
  shortcut; retain them for investigation and recovery.

## 13. Common errors and fixes

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Backend fails to start with `SECRET_KEY must be...` | Missing, short, or placeholder `SECRET_KEY` with `ENVIRONMENT=production` | Set a random value of at least 32 characters in Render secrets |
| Backend fails with `FIREBASE_PROJECT_ID is required...` | `AUTH_MODE=dual`/`firebase` or `DATA_BACKEND=firestore` without project ID | Set `FIREBASE_PROJECT_ID` and align it with Vercel and the service account |
| Backend fails with `Firebase credentials are required...` | No `FIREBASE_CREDENTIALS_JSON`, path, or ADC | Add `FIREBASE_CREDENTIALS_JSON` in Render secrets (valid JSON) |
| Backend fails with `...EMULATOR_HOST must not be set in production` | Emulator variable copied from local development | Clear `FIREBASE_AUTH_EMULATOR_HOST`, `FIRESTORE_EMULATOR_HOST`, and emulator URL variables |
| Backend fails with wildcard CORS message | `FRONTEND_URL=*` | Set exact Vercel origin(s), comma-separated, no trailing slash |
| `/api/v1/health/ready` returns `503 not_configured` | Backend datastore env missing | For the target, set `DATA_BACKEND=firestore` + Firebase project/credentials; for rollback, set `MONGODB_URI` |
| `/api/v1/health/ready` returns `503 unavailable` | Datastore unreachable, credentials/permissions wrong, or Firestore index probe failed | Check Render logs (safe fields only), Firestore database ID/region, service-account roles, and network access; do not disable the probe |
| Browser shows CORS error | `FRONTEND_URL` missing the exact Vercel origin, trailing slash, or not redeployed | Set the exact origin and restart/redeploy Render; verify with `OPTIONS` |
| Login succeeds at Firebase but API returns `401` | Frontend/backend project IDs differ, wrong `AUTH_MODE`/`VITE_AUTH_MODE`, or missing service-account permissions | Align project IDs and modes; verify the Admin credential and authorized domain |
| Firebase Auth says domain not authorized | Vercel/preview domain missing in Firebase Authentication settings | Add the exact domain under Authentication → Settings → Authorized domains |
| Frontend shows "Firebase Authentication ... not fully configured" | Missing `VITE_FIREBASE_*` values with `VITE_AUTH_MODE=dual`/`firebase` | Add all required public Web values in Vercel and redeploy |
| Frontend calls `127.0.0.1` or fails API requests after deploy | `VITE_API_BASE_URL` not set in Vercel Production or deployment not rebuilt | Set `https://<render-service>.onrender.com/api` and redeploy |
| Deep link `/app/...` returns Vercel 404 | Root Directory wrong (so `frontend/vercel.json` not used) or rewrite missing | Set Vercel Root Directory to `frontend`/`FixQuest_AI/frontend`; keep `vercel.json` rewrite |
| AI diagnosis returns `503 AI_UNAVAILABLE` | AI key/model missing, timeout, malformed output, or unsafe output | Configure `AI_API_KEY`/`AI_MODEL`/`AI_BASE_URL` on Render; check provider status; do not fabricate answers |
| `429 RATE_LIMITED` during testing | More than 10 auth/min, 30 AI/min, or 120 general/min from one client | Wait for `Retry-After`; use fictional accounts sparingly. Per-process limits reset on restart |
| Firestore error `FAILED_PRECONDITION` mentions a missing index | Composite index missing or still building, or `firestore.indexes.json` not deployed | Deploy indexes with `--project`, wait for build in Firebase console, retry |
| Render build fails on Python/dependency version | Unsupported Python version or stale dependency resolution | Set `PYTHON_VERSION=3.13.14`, use `pip install --upgrade pip && pip install -r requirements.txt` |
| Render health check fails during DB outage | Platform is probing readiness or app failed startup guard | Use `/api/v1/health` for liveness; fix readiness/datastore separately |
| Admin page returns forbidden | User lacks stored admin role, is inactive, or is a demo account | Promote only a fictional non-demo account in a demo/staging database; check with an admin in the DB |
| Mobile/desktop UI looks stale after env change | Vite inlined old env values | Redeploy Vercel after changing `VITE_*`; hard-refresh browser |

## 14. Known deployment limitations

- No deployment, custom domain, Firebase rules/index deployment, live Firebase
  verification, or production migration was executed in Phase 9.
- Firebase/Firestore and emulator behavior is covered by fakes/static checks,
  not live Google services; no Firestore emulator rules-unit test ran.
- Rate limiting is per process, not distributed; multiple Render instances need
  shared storage or proxy protection.
- No background scheduler or email/SMS/push delivery exists. Notifications are
  in-app and generated lazily at most once per owner per UTC day.
- Warranty document uploads are unavailable by design (metadata only).
- Legacy JWT sessions are memory-only; Firebase sessions persist via the
  Firebase SDK (`browserLocalPersistence`). There is no refresh-token endpoint
  for legacy JWTs.
- API docs (`/docs`, `/redoc`, `/openapi.json`) are public by default in the
  current code.
- `pip-audit` is not installed; no Python CVE scan was run. `npm audit` reported
  0 vulnerabilities across 311 dependencies on 2026-12-25.
- No browser E2E, screen-reader, load, penetration, or Lighthouse test was run as
  part of Phase 9. See `docs/KNOWN_ISSUES.md` and
  `docs/phase9-completion-report.md`.

## 15. Related documents

- `docs/PRODUCTION_ENV_REFERENCE.md` — complete variable reference.
- `docs/phase9-completion-report.md` — Phase 9 audit, verification results, and
  explicit confirmation of what was not changed or deployed.
- `docs/FINAL_PROJECT_REPORT.md` — full project report.
- `docs/FINAL_DEMO_GUIDE.md` — demonstration and viva preparation.
- `docs/deployment.md` — earlier detailed Render/Vercel/MongoDB-Atlas operational
  notes and release checklist.
- `docs/firestore-data-model.md` and `docs/firebase-migration.md` — Firestore
  layout, indexes, and migration procedure.
