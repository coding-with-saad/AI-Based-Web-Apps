# FixQuest AI — Environment Setup Guide

> Placeholders only. Never commit real credentials, service-account JSON, API
> keys, or `.env` files. The repository `.gitignore` blocks `.env*` (except
> examples), service-account files, keys, dumps, and migration reports.

## 1. Prerequisites

- Python 3.13, Node.js 20.19+/22.12+/24+, npm
- A Firebase project (for Firebase Auth / Firestore work)
- An AI provider key and OpenAI-compatible base URL (for live AI answers)
- Optional: MongoDB Atlas only for the rollback backend

## 2. Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and fill in placeholders.

### Core

| Variable | Purpose | Default |
| --- | --- | --- |
| `APP_NAME` | Display name | `FixQuest AI` |
| `ENVIRONMENT` | `development`, `test`, or `production` | `development` |
| `SECRET_KEY` | Legacy JWT signing (>=32 chars in production) | dev placeholder |
| `JWT_ALGORITHM` | Legacy JWT algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Legacy token lifetime | `60` |
| `FRONTEND_URL` | Allowed CORS origin(s), comma-separated | `http://localhost:5173` |
| `LOG_LEVEL` | `DEBUG`/`INFO`/`WARNING`/`ERROR` | `INFO` |
| `API_V1_PREFIX` | Canonical API prefix | `/api/v1` |

### Authentication

| Variable | Purpose |
| --- | --- |
| `AUTH_MODE` | `legacy`, `dual`, or `firebase` |
| `FIREBASE_PROJECT_ID` | Firebase project id |
| `FIREBASE_CREDENTIALS_JSON` | Service-account JSON (single line) — secret |
| `FIREBASE_CREDENTIALS_PATH` | Path to service-account JSON outside the repo — secret |
| `GOOGLE_APPLICATION_CREDENTIALS` | ADC file path — secret |
| `FIREBASE_AUTH_EMULATOR_HOST` | Dev only, e.g. `127.0.0.1:9099` (host:port, no scheme) |
| `FIREBASE_CHECK_REVOKED` | Extra revocation check per request |
| `FIREBASE_ENABLE_LEGACY_LINKING` | Lazy linking during dual-mode login |

Credential precedence: `FIREBASE_CREDENTIALS_JSON`, then
`FIREBASE_CREDENTIALS_PATH`, then `GOOGLE_APPLICATION_CREDENTIALS`, or the Auth
emulator host. `FIREBASE_PROJECT_ID` is always required for Firebase/Firestore
work, and must match the frontend `VITE_FIREBASE_PROJECT_ID` and the
service-account/Web-app project. A path in `FIREBASE_CREDENTIALS_PATH` is passed
directly to the Admin SDK, so it may point outside the repository (recommended);
use forward slashes or an absolute path to avoid escaping issues in `.env`.
`SECRET_KEY` is not a Firebase setting but is still required in production
validation even when Firebase Auth is used.

### Data

| Variable | Purpose |
| --- | --- |
| `DATA_BACKEND` | `mongodb` (default/rollback) or `firestore` |
| `FIRESTORE_DATABASE` | Firestore database id, default `(default)` |
| `FIRESTORE_EMULATOR_HOST` | Dev only, e.g. `127.0.0.1:8080` |
| `FIRESTORE_CONVERSATION_LIMIT` | Conversation cap, default `10` |
| `MONGODB_URI` | Rollback database connection string |
| `DATABASE_NAME` | MongoDB database name |
| `MONGODB_*` | Connection tuning |

### Abuse protection and headers

| Variable | Default |
| --- | --- |
| `RATE_LIMIT_ENABLED` | `true` |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` |
| `RATE_LIMIT_REQUESTS` | `120` |
| `RATE_LIMIT_AUTH_REQUESTS` | `10` |
| `RATE_LIMIT_AI_REQUESTS` | `30` |
| `TRUST_PROXY_HEADERS` | `false` |
| `SECURITY_HEADERS_ENABLED` | `true` |

### AI

| Variable | Purpose |
| --- | --- |
| `AI_PROVIDER` | Provider label |
| `AI_API_KEY` | Server-side key — secret |
| `AI_MODEL` | Model identifier |
| `AI_BASE_URL` | OpenAI-compatible base URL |
| `AI_TIMEOUT_SECONDS` | Request timeout |
| `AI_MAX_RETRIES` | Bounded retries |

## 3. Frontend (`frontend/.env`)

Only public values belong here; Vite inlines them at build time.

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Backend base including `/api`, e.g. `https://api.example.com/api` |
| `VITE_AUTH_MODE` | Must match the backend mode |
| `VITE_FIREBASE_API_KEY` | Public web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Public auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Public project id |
| `VITE_FIREBASE_APP_ID` | Public web app id |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Optional public sender id |
| `VITE_FIREBASE_AUTH_EMULATOR_URL` | Dev only |

Never put the service-account JSON, AI key, JWT secret, or Mongo URI in `VITE_*`.

## 4. Firebase setup

1. Create a Firebase project in the console.
2. Authentication → Sign-in method → enable **Email/Password**.
3. Authentication → Settings → Authorized domains: add the Vercel production
   domain (and preview domains if used) plus `localhost` for development.
4. Register a **Web app** and copy the public config to `VITE_FIREBASE_*`.
5. Project settings → Service accounts → generate a private key JSON. Store it
   in Render's secret environment (or a secret manager) as
   `FIREBASE_CREDENTIALS_JSON`; never commit it.
6. Enable Firestore (Native mode), choose a region, and create the default
   database (or the named database used by `FIRESTORE_DATABASE`).
7. Deploy rules and indexes from the repository root:
   `firebase deploy --only firestore:rules,firestore:indexes`

## 5. Optional emulators

With the Firebase CLI installed:

```bash
firebase emulators:start --only auth,firestore --project <your-project-id>
```

Then set `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`,
`FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`, and
`VITE_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099`.
Emulator settings are refused in production.

Notes:
- Host variables use `host:port` with no scheme; the frontend emulator URL
  includes `http://`.
- The Auth emulator lets the Admin SDK initialize without a service account.
  The Firestore emulator alone does **not** replace Auth credentials: configure
  real credentials or also run the Auth emulator, otherwise initialization fails
  with a configuration error. Real Firebase Auth plus the Firestore emulator is
  supported and uses the configured credentials.
- In `dual`/`firebase` mode the frontend requires non-empty
  `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
  `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` even when using the
  emulator. Missing values now show a configuration error instead of falling
  back to legacy login. Use your real Web-app values or non-secret emulator
  placeholders; never put Admin SDK credentials in `VITE_*`.
- No `.firebaserc` exists in the repository, so pass `--project` to CLI commands.

See `docs/FIREBASE_LOCAL_SETUP_CHECKLIST.md` for the full local setup and safe
verification checklist.

## 6. Local verification

During development the default modes remain `AUTH_MODE=legacy` and
`DATA_BACKEND=mongodb`. `GET /api/v1/health/ready` checks MongoDB in that mode.
When `DATA_BACKEND=firestore`, readiness performs a single lightweight Admin SDK
read (`_readiness/probe`) and returns `503` with a safe generic payload if the
database is unreachable; it never exposes credentials or error details.

```powershell
# Backend
cd backend
.\.venv\Scripts\python.exe -m compileall app
.\.venv\Scripts\python.exe -m pytest -q

# Frontend
cd frontend
npm run typecheck
npx vitest run --maxWorkers=1
npm run build
```

## 7. Production configuration checklist

- [ ] Firebase project + Email/Password + authorized domains
- [ ] Service-account JSON only in Render secrets / secret manager
- [ ] `FIREBASE_PROJECT_ID` (must match `VITE_FIREBASE_PROJECT_ID`)
- [ ] `DATA_BACKEND` chosen (`firestore` for the target architecture)
- [ ] `AUTH_MODE` chosen (`dual` or `firebase` after account migration)
- [ ] `FRONTEND_URL` = exact Vercel origin(s), no wildcard
- [ ] `SECRET_KEY` strong (still required by settings even in Firebase mode)
- [ ] AI key/model/base URL
- [ ] `RATE_LIMIT_*` reviewed; `TRUST_PROXY_HEADERS` correct for the proxy
- [ ] Vercel `VITE_API_BASE_URL` + Firebase web values
- [ ] Firestore rules/indexes deployed
- [ ] Migration dry run reviewed before any cutover
