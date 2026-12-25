# FixQuest AI — Production Environment Reference

**Date:** 2026-12-25  
**Scope:** Production and hosting configuration for the Render (backend), Vercel
(frontend), Firebase Authentication, and Cloud Firestore target architecture.
This reference documents variable ownership, purpose, required status, and
placeholder examples only. It contains no real credentials.

> **Current repository defaults are unchanged.** The tracked templates keep
> `AUTH_MODE=legacy`, `DATA_BACKEND=mongodb`, and `VITE_AUTH_MODE=legacy`.
> Switching those values is a deployment/cutover decision made by the operator
> in Render and Vercel, not by editing the examples. The target deployment
> topology uses Firebase Authentication and Cloud Firestore; the legacy
> MongoDB/JWT path remains available for rollback.

## 1. Ownership and secret rules

| Owner | Where values are set | What belongs there |
| --- | --- | --- |
| Backend (Render) | Render Web Service environment / secret values | Backend runtime settings, JWT secret, Firebase Admin service-account credentials, AI provider key, rollback MongoDB URI |
| Frontend (Vercel) | Vercel Project Settings → Environment Variables (Production, and Preview if used) | Public API base URL and public Firebase Web app identifiers only |
| Platform (Render/Vercel) | Provider build/runtime settings | Python/Node versions, build commands, start command, health check path, root directory |

Rules:

- Only `backend/.env.example` and `frontend/.env.example` are tracked. Never
  commit `backend/.env`, `frontend/.env`, service-account JSON, private keys,
  MongoDB dumps, or migration reports.
- `VITE_*` variables are inlined into the browser bundle at build time. They
  must never contain `SECRET_KEY`, `FIREBASE_CREDENTIALS_JSON`, a service-account
  private key, `MONGODB_URI`, or `AI_API_KEY`.
- Firebase Web values (`VITE_FIREBASE_*`) are public identifiers. The Firebase
  Admin SDK service-account credential is server-side only.
- Change Vercel variables and redeploy; Vite does not read build-time variables
  from the browser or at runtime.

## 2. Backend variables (Render)

### 2.1 Core and security

| Variable | Purpose | Production requirement | Secret | Placeholder / default |
| --- | --- | --- | --- | --- |
| `APP_NAME` | Application display name | Optional | No | Default `FixQuest AI` |
| `ENVIRONMENT` | Enables the production configuration guard | **Required**: `production` | No | `production` |
| `SECRET_KEY` | Legacy JWT HS256 signing key; also validated in Firebase modes | **Required**; at least 32 characters, not a placeholder | **Yes** | `<generate-with-secrets.token_urlsafe(48)>` |
| `JWT_ALGORITHM` | Legacy JWT algorithm | Optional; keep default | No | Default `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Legacy access-token lifetime | Optional | No | Default `60` |
| `FRONTEND_URL` | Exact allowed CORS origin(s), comma-separated | **Required**: final Vercel origin(s), no `*`, no trailing slash, no path | No | `https://<vercel-production-domain>` |
| `LOG_LEVEL` | Backend log verbosity | Optional | No | `INFO` |
| `API_V1_PREFIX` | Canonical API mount path | Optional; keep default (`/api/v1`) | No | `/api/v1` |
| `SECURITY_HEADERS_ENABLED` | Adds safe response headers; HSTS in HTTPS production | Optional | No | Default `true` |
| `TRUST_PROXY_HEADERS` | Uses the first `X-Forwarded-For` hop for rate-limit keys | Set `true` on Render (trusted reverse proxy); leave `false` if clients can reach the process directly | No | `true` |
| `RATE_LIMIT_ENABLED` | Enables per-process sliding-window rate limiting | Optional; recommended `true` | No | `true` |
| `RATE_LIMIT_WINDOW_SECONDS` | Rate-limit window | Optional | No | `60` |
| `RATE_LIMIT_REQUESTS` | General requests per window per client | Optional | No | `120` |
| `RATE_LIMIT_AUTH_REQUESTS` | Login/register/password-change attempts per window | Optional | No | `10` |
| `RATE_LIMIT_AI_REQUESTS` | Diagnosis/exchange calls per window | Optional | No | `30` |

Generate a strong secret locally, then paste it only into Render's secret
field:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Production validation refuses placeholders/short `SECRET_KEY` values, wildcard
CORS origins, invalid auth/data modes, missing Firebase settings for Firebase or
Firestore modes, and emulator host variables.

### 2.2 Authentication and Firebase Admin

| Variable | Purpose | Production requirement | Secret | Placeholder / default |
| --- | --- | --- | --- | --- |
| `AUTH_MODE` | Backend token verification mode: `legacy`, `dual`, or `firebase` | **Decision required**: target deployment uses `dual` during transition or `firebase` after account migration; the tracked default remains `legacy` | No | `dual` (or `firebase`) |
| `FIREBASE_PROJECT_ID` | Firebase project used for Admin SDK and token audience checks | **Required** when `AUTH_MODE` is `dual`/`firebase` or `DATA_BACKEND=firestore`; must equal `VITE_FIREBASE_PROJECT_ID` and the service-account project | No | `<firebase-project-id>` |
| `FIREBASE_CREDENTIALS_JSON` | Full service-account JSON in one environment value | **Required** (preferred on Render) unless another credential source is used | **Yes** | `<single-line-service-account-json>` |
| `FIREBASE_CREDENTIALS_PATH` | Absolute path to a service-account JSON file | Local/VM alternative; not recommended for ephemeral Render filesystems | **Yes** (path to key material) | `C:/Users/<user>/secrets/fixquest/service-account.json` |
| `GOOGLE_APPLICATION_CREDENTIALS` | Standard ADC file path alternative | Alternative only; do not set multiple credential sources unless intentional | **Yes** (path to key material) | `C:/Users/<user>/secrets/fixquest/adc.json` |
| `FIREBASE_AUTH_EMULATOR_HOST` | Auth emulator `host:port` | **Development only**; must be empty in production | No | Empty in production |
| `FIREBASE_CHECK_REVOKED` | Extra revoked-token check per request | Optional | No | `false` |
| `FIREBASE_ENABLE_LEGACY_LINKING` | Lazy Firebase linking for dual-mode legacy login | Optional | No | `true` |

Credential precedence in the backend: `FIREBASE_CREDENTIALS_JSON` →
`FIREBASE_CREDENTIALS_PATH` → `GOOGLE_APPLICATION_CREDENTIALS` → Auth emulator
(development only). A Firestore emulator alone does not replace Auth
credentials. `SECRET_KEY` is still required by the production guard even when
`AUTH_MODE=firebase`.

### 2.3 Data backend

| Variable | Purpose | Production requirement | Secret | Placeholder / default |
| --- | --- | --- | --- | --- |
| `DATA_BACKEND` | Repository implementation: `mongodb` or `firestore` | **Decision required**: target is `firestore` after reviewed migration; `mongodb` is the rollback path; tracked default remains `mongodb` | No | `firestore` |
| `FIRESTORE_DATABASE` | Firestore database ID | Optional; required only if a named database is used | No | `(default)` |
| `FIRESTORE_EMULATOR_HOST` | Firestore emulator `host:port` | **Development only**; must be empty in production | No | Empty in production |
| `FIRESTORE_CONVERSATION_LIMIT` | Maximum AI conversations retained per account | Optional; keep default unless product policy changes | No | `10` |
| `MONGODB_URI` | Rollback MongoDB connection string | **Required only when `DATA_BACKEND=mongodb`**; target Firestore deployment may keep it for rollback or leave it unset | **Yes** | `mongodb+srv://<user>:<password>@<cluster>/...` |
| `DATABASE_NAME` | MongoDB database name | Required when MongoDB is used; keep separate from development | No | `fixquest_ai` |
| `MONGODB_SERVER_SELECTION_TIMEOUT_MS` | MongoDB server-selection timeout | Optional | No | `5000` |
| `MONGODB_CONNECT_TIMEOUT_MS` | MongoDB connect timeout | Optional | No | `5000` |
| `MONGODB_SOCKET_TIMEOUT_MS` | MongoDB socket timeout | Optional | No | `10000` |
| `MONGODB_MAX_POOL_SIZE` | MongoDB pool maximum | Optional | No | `20` |
| `MONGODB_MIN_POOL_SIZE` | MongoDB pool minimum | Optional | No | `0` |

When `DATA_BACKEND=firestore`, Firestore rules and composite indexes must be
deployed from the repository root before production traffic is switched. See
`docs/PHASE9_DEPLOYMENT_GUIDE.md`.

### 2.4 AI provider

| Variable | Purpose | Production requirement | Secret | Placeholder / default |
| --- | --- | --- | --- | --- |
| `AI_PROVIDER` | Provider label stored/used for diagnostics | Optional | No | `openai_compatible` |
| `AI_API_KEY` | Server-side API key for the AI provider | Required for live AI diagnoses; never expose to the browser | **Yes** | `<provider-api-key>` |
| `AI_MODEL` | Model identifier accepted by the provider | Required for live AI diagnoses | No | `<provider-model-id>` |
| `AI_BASE_URL` | OpenAI-compatible base URL | Optional | No | `https://api.openai.com/v1` |
| `AI_TIMEOUT_SECONDS` | Per-request provider timeout | Optional | No | `20` |
| `AI_MAX_RETRIES` | Bounded retry count | Optional | No | `2` |

If the key or model is absent, ordinary AI diagnosis returns
`503 AI_UNAVAILABLE` rather than fabricating a result. Hazardous symptom input
can still receive deterministic safety-only guidance. Never put `AI_API_KEY`
in Vercel or any `VITE_*` variable.

## 3. Frontend variables (Vercel)

| Variable | Purpose | Production requirement | Secret | Placeholder / default |
| --- | --- | --- | --- | --- |
| `VITE_API_BASE_URL` | Backend base URL including `/api`; the client appends `/v1/...` | **Required**: deployed Render URL + `/api`; no localhost; no trailing slash | No | `https://<render-service>.onrender.com/api` |
| `VITE_AUTH_MODE` | Frontend auth flow: `legacy`, `dual`, or `firebase` | **Decision required**: must match backend `AUTH_MODE`; tracked default remains `legacy` | No | `dual` (or `firebase`) |
| `VITE_FIREBASE_API_KEY` | Public Firebase Web API key | Required when `VITE_AUTH_MODE` is `dual`/`firebase` | No (public identifier) | `<firebase-web-api-key>` |
| `VITE_FIREBASE_AUTH_DOMAIN` | Public Firebase Auth domain | Required when Firebase Auth is enabled | No (public identifier) | `<firebase-project-id>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Public Firebase project ID | Required when Firebase Auth is enabled; **must equal backend `FIREBASE_PROJECT_ID`** | No (public identifier) | `<firebase-project-id>` |
| `VITE_FIREBASE_APP_ID` | Public Firebase Web app ID | Required when Firebase Auth is enabled | No (public identifier) | `<firebase-web-app-id>` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Public Firebase sender ID | Optional | No (public identifier) | `<firebase-sender-id>` |
| `VITE_FIREBASE_AUTH_EMULATOR_URL` | Auth emulator URL **with** scheme | **Development only**; must be empty in production | No | Empty in production |

Notes:

- Set these in Vercel's **Production** environment and redeploy. If Preview
  deployments should use Firebase, configure a separate preview environment
  with the matching project/API settings.
- The source fallback in `frontend/src/lib/api/client.ts` is
  `http://127.0.0.1:8000/api` for local development. Production is ready only
  when `VITE_API_BASE_URL` is set to the deployed HTTPS backend and the built
  bundle contains that production base URL.
- Missing required Firebase Web values in `dual`/`firebase` mode produce a
  visible configuration error in the auth UI rather than silently falling back
  to legacy login.
- A `VITE_FIREBASE_PROJECT_ID` that differs from backend `FIREBASE_PROJECT_ID`
  causes Firebase ID-token verification failures (`401`).

## 4. Platform settings (not application variables)

| Platform | Setting | Value |
| --- | --- | --- |
| Render | Root Directory | `FixQuest_AI/backend` when the Git root is the parent workspace; `backend` if the project is its own repository root |
| Render | Runtime | Python 3 |
| Render | `PYTHON_VERSION` | `3.13.14` (or latest compatible 3.13 patch) |
| Render | Build Command | `pip install --upgrade pip && pip install -r requirements.txt` |
| Render | Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Render | Health Check Path | `/api/v1/health` (liveness; monitor `/api/v1/health/ready` separately) |
| Vercel | Root Directory | `FixQuest_AI/frontend` when the Git root is the parent workspace; `frontend` if the project is its own repository root |
| Vercel | Framework Preset | Vite |
| Vercel | Install Command | `npm ci` |
| Vercel | Build Command | `npm run build` |
| Vercel | Output Directory | `dist` |
| Vercel | Node.js Version | Node 22 or 24 (satisfies the installed Vite toolchain; verified locally with Node `24.14.0`) |

## 5. Safe configuration verification

Run from `backend/` without printing values:

```powershell
.\.venv\Scripts\python.exe -c "from app.core.config import get_settings; s=get_settings(); print('environment_production=', s.environment.strip().lower() in {'production','prod'}); print('auth_mode=', s.auth_mode.strip().lower()); print('data_backend=', s.data_backend.strip().lower()); print('frontend_origin_count=', len(s.cors_origins)); print('wildcard_cors=', any(o == '*' for o in s.cors_origins)); print('firebase_project_set=', bool(s.firebase_project_id.strip())); print('firebase_credentials_set=', s.firebase_configured); print('ai_key_set=', bool(s.ai_api_key.strip())); print('emulator_auth_set=', bool(s.firebase_auth_emulator_host.strip())); print('emulator_firestore_set=', bool(s.firestore_emulator_host.strip()))"
```

Do not paste real environment values into documentation, chat, or Git. If the
production guard raises at startup, fix the named missing/placeholder setting;
the error does not require exposing any secret.

## 6. Related documents

- `docs/PHASE9_DEPLOYMENT_GUIDE.md` — step-by-step Firebase, Render, Vercel,
  smoke-test, rollback, and troubleshooting guide.
- `docs/ENVIRONMENT_SETUP_GUIDE.md` — local development setup and credential
  precedence.
- `backend/.env.example`, `frontend/.env.example` — tracked templates with
  placeholder values only.
