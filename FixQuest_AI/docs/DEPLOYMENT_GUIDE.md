# FixQuest AI — Deployment Guide

> Prepared, **not executed**. No Render/Vercel/Firebase deployment was performed
> from this repository. Follow these steps only after approval.

## 1. Target topology

| Component | Platform | Notes |
| --- | --- | --- |
| Frontend (React/Vite) | Vercel | Static build from `frontend/dist` |
| Backend (FastAPI) | Render Web Service | `uvicorn app.main:app` |
| Authentication | Firebase Authentication | Email/Password |
| Database | Cloud Firestore | Admin SDK from the backend |
| AI provider | External OpenAI-compatible API | Server-side key only |

## 2. Preconditions

- Git repository containing this project (do not commit `.env` files).
- Firebase project with Email/Password enabled.
- Render account + Vercel account (to be created/configured only with approval).
- AI provider key.
- Optional MongoDB Atlas only for the rollback backend.

## 3. Firebase and Firestore

1. Create the Firebase project and enable **Email/Password**.
2. Add authorized domains: the Vercel production domain and `localhost`.
3. Register a Web app; copy the public config for Vercel.
4. Generate a service-account key; store it only in Render secrets.
5. Create the Firestore database in Native mode.
6. From the repository root (Firebase CLI logged in):

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

`firestore.rules` denies all direct client access. `firestore.indexes.json`
declares the composite indexes the repositories use.

## 4. Backend on Render

Create a **Web Service** from the Git repository.

| Setting | Value |
| --- | --- |
| Root Directory | `FixQuest_AI/backend` (or `backend` if the repo root is `FixQuest_AI`) |
| Runtime | Python 3 |
| Build Command | `pip install --upgrade pip && pip install -r requirements.txt` |
| Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Health Check Path | `/api/v1/health` (liveness) |

Environment (see `docs/ENVIRONMENT_SETUP_GUIDE.md` for every variable):

```env
ENVIRONMENT=production
SECRET_KEY=<strong random secret>
FRONTEND_URL=https://<your-vercel-domain>
DATA_BACKEND=firestore
AUTH_MODE=dual            # or firebase after all accounts are migrated
FIREBASE_PROJECT_ID=<project-id>
FIREBASE_CREDENTIALS_JSON=<service-account JSON>   # Render secret
AI_API_KEY=<provider key>                          # Render secret
AI_MODEL=<model>
AI_BASE_URL=https://<provider>/v1
RATE_LIMIT_ENABLED=true
TRUST_PROXY_HEADERS=true   # only if Render is the trusted proxy
```

Notes:
- Do not use `--reload` in production.
- Production validation refuses a weak `SECRET_KEY`, wildcard CORS, incomplete
  Firebase config when `DATA_BACKEND=firestore`, and emulator hosts.
- Readiness: `GET /api/v1/health/ready` should report the configured backend.
  With `DATA_BACKEND=firestore` it performs one lightweight Admin SDK read
  (`_readiness/probe`) and returns `503` with a generic body on failure.
- `FIREBASE_PROJECT_ID` on Render and `VITE_FIREBASE_PROJECT_ID` on Vercel must
  be the same Firebase project ID as the service account.
- The rate limiter is per process; multiple Render instances need a shared store
  for a global limit.

## 5. Frontend on Vercel

| Setting | Value |
| --- | --- |
| Root Directory | `FixQuest_AI/frontend` (or `frontend`) |
| Framework | Vite |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

Environment (public values only):

```env
VITE_API_BASE_URL=https://<render-service>/api
VITE_AUTH_MODE=dual            # must match the backend
VITE_FIREBASE_API_KEY=<public>
VITE_FIREBASE_AUTH_DOMAIN=<project>.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=<project>
VITE_FIREBASE_APP_ID=<public>
```

`frontend/vercel.json` rewrites SPA deep links to `index.html`.

## 6. AI provider

Set `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL`, `AI_TIMEOUT_SECONDS`,
and `AI_MAX_RETRIES` on Render only. If the key is missing, the API returns
`503 AI_UNAVAILABLE` (or deterministic safety-only guidance for hazardous input)
instead of inventing an answer.

## 7. Deployment order

1. Firebase project, Auth, Firestore, rules/indexes.
2. Backend secrets and Render service.
3. Verify `/api/v1/health` and `/api/v1/health/ready`.
4. Vercel frontend with `VITE_API_BASE_URL` and Firebase web config.
5. Set Render `FRONTEND_URL` to the exact Vercel origin; redeploy backend.
6. Run the smoke checks below.

## 8. Post-deploy smoke checks

```bash
curl -i https://<backend>/api/v1/health
curl -i https://<backend>/api/v1/health/ready
curl -i -X OPTIONS https://<backend>/api/v1/auth/login \
  -H "Origin: https://<frontend>" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type"
```

Browser:
1. Register a new account; verify Email/Password works.
2. Refresh: the Firebase session should be restored.
3. Create/edit/archive an appliance; verify isolation with a second account.
4. Run a diagnosis; if AI is unconfigured, verify the honest error.
5. Start a conversation, send a message, delete it.
6. Create a maintenance task, complete it, verify the next recurrence.
7. Create a warranty; verify status.
8. Browse technicians; verify demo labels.
9. Sign out; verify a protected deep link redirects to login.

## 9. Data migration / cutover (not performed)

Before switching production traffic to Firestore:

1. Back up MongoDB.
2. Run the migration dry run:
   `python scripts/migrate_to_firestore.py`
3. Review the per-collection counts/conflicts report.
4. Apply to staging; spot-check each collection.
5. Apply to production only with approval, then set
   `DATA_BACKEND=firestore` and `AUTH_MODE=dual`.
6. Keep MongoDB as rollback until the cutover is verified.

## 10. Rollback

- Render: redeploy the previous build.
- Vercel: instant rollback to a previous deployment.
- Data: set `DATA_BACKEND=mongodb` and restore from a verified backup if needed.
  Never drop collections as part of a release.

## 11. Release checklist

- [ ] No `.env`, service-account JSON, keys, or dumps in Git
- [ ] Backend tests, `compileall`, frontend typecheck/tests/build pass
- [ ] `SECRET_KEY` strong and Render-only
- [ ] `FRONTEND_URL` exact, no wildcard
- [ ] Firebase project/authorized domains/Auth enabled
- [ ] Firestore rules and indexes deployed
- [ ] Service account only in Render secrets
- [ ] `VITE_*` contains no secrets
- [ ] AI key configured (or AI-unavailable behavior accepted)
- [ ] Migration dry run reviewed (if cutting over data)
- [ ] Post-deploy smoke checks completed
