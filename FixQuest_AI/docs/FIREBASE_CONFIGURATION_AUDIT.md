# FixQuest AI — Firebase Configuration & Readiness Audit (Step 1)

Date: 2026-12-17
Scope: read-only inspection of the existing Firebase/Firestore configuration.
No application source code, configuration, `AUTH_MODE`, or `DATA_BACKEND` was
changed; no credentials were created, printed, or requested; nothing was deployed
or migrated.

> **Status:** the code is ready to accept a real Firebase project, but **no live
> Firebase configuration exists in this checkout**. No `.env` files, no
> service-account file, no `.firebaserc`, and no Firebase project ID are present.
> Everything below distinguishes *implemented support* from *configured values*.
>
> **Step 2 update:** all seven code-level findings in section 10 (A–G) were
> fixed and covered by tests. The original findings are kept below as the audit
> record. **Step 3 update:** local setup steps are consolidated in
> `docs/FIREBASE_LOCAL_SETUP_CHECKLIST.md`; this file remains the historical
> audit. No credentials were created or configured.

---

## 1. Firebase Configuration Already Implemented

### Backend — Firebase Admin SDK (`backend/app/core/firebase.py`)
- Lazy, process-wide initialization; importing the app or running legacy tests
  never requires Firebase credentials.
- Credential precedence:
  1. `FIREBASE_CREDENTIALS_JSON` (service-account JSON as an env value),
  2. `FIREBASE_CREDENTIALS_PATH` (service-account file),
  3. `GOOGLE_APPLICATION_CREDENTIALS` (ADC file path),
  4. Auth/Firestore emulator host (no service account required).
- `FIREBASE_PROJECT_ID` is required for every path.
- Supports `FIREBASE_AUTH_EMULATOR_HOST` and `FIRESTORE_EMULATOR_HOST`.
- ID-token verification with optional revocation check
  (`FIREBASE_CHECK_REVOKED`), user create/update/delete, custom tokens,
  disable/enable, refresh-token revocation.
- Safe domain errors (`FirebaseConfigError`, `FirebaseTokenError`,
  `FirebaseServiceError`) so credentials/tokens are never logged.
- `AUTH_MODE` supports `legacy` (default), `dual`, `firebase`.
- `initialize_firebase_if_configured()` performs a best-effort startup init;
  failures only degrade readiness, never crash startup.
- Shutdown deletes the cached Firebase app.

### Backend — Firestore (`backend/app/core/firestore.py`, `app/db/firestore_backend.py`)
- Reuses the same Firebase Admin app/credentials as Authentication.
- `DATA_BACKEND` supports `mongodb` (default/rollback) and `firestore`.
- `FIRESTORE_DATABASE` selects a named database (default `(default)`).
- `FIRESTORE_EMULATOR_HOST` is honored and refused in production.
- Lazy client creation, transactional writes, collection-group queries, count
  aggregation, owner-scoped subcollections.
- Admin SDK bypasses Firestore rules by design; all authorization stays in
  FastAPI.

### Backend — production guards (`backend/app/core/config.py`)
`assert_secure_production_settings()` fails fast in `ENVIRONMENT=production` when:
- `DATA_BACKEND=firestore` and `FIREBASE_PROJECT_ID` or credentials are missing;
- `AUTH_MODE=dual|firebase` and Firebase project/credentials are missing;
- emulator hosts are set in production;
- `SECRET_KEY` is weak or shorter than 32 characters;
- CORS contains `*`.

`/api/health/ready` reports Firestore readiness and 503 when Firebase settings are
missing.

### Frontend — Firebase Web SDK (`frontend/src/lib/firebase/config.ts`, `lib/auth/firebaseAuth.ts`)
- Public config read from `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
  `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, optional
  `VITE_FIREBASE_MESSAGING_SENDER_ID`.
- `VITE_AUTH_MODE=legacy|dual|firebase` mirrors the backend (invalid values fall
  back to `legacy`).
- Lazy initialization; explicit error if Firebase mode is requested with
  incomplete web config.
- `browserLocalPersistence` via `initializeAuth`, so Firebase sessions survive a
  refresh; the API ID token itself remains in memory.
- `onIdTokenChanged` subscription restores the session and refreshes tokens.
- Email/password sign-in, custom-token exchange (dual mode), sign-out, password
  reset, reauthenticated password change.
- `VITE_FIREBASE_AUTH_EMULATOR_URL` connects the Auth emulator.
- The browser never imports `firebase/firestore` and never talks to Firestore or
  the AI provider directly.

### Firebase project files
- `firebase.json`: points at `firestore.rules` and `firestore.indexes.json`.
- `firestore.rules`: deny-all for direct client reads/writes (Admin SDK bypasses
  rules; FastAPI is the only data gateway).
- `firestore.indexes.json`: composite indexes for users, appliances, diagnoses,
  maintenance, warranties, technicians, feedback, audit logs, plus an
  appliances collection-group index.
- `.gitignore`: ignores `.env`, `.env.*` (except examples), `*firebase-adminsdk*.json`,
  `*service-account*.json`, `serviceAccount*.json`.

### Emulator/local-development support
Supported by design:
- Backend: `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`,
  `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` (host:port, **no scheme**).
- Frontend: `VITE_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099`
  (full URL, **with scheme**).
- Templates and `docs/ENVIRONMENT_SETUP_GUIDE.md` document this.

---

## 2. Missing Firebase Configuration

Nothing is misnamed. The following are absent because they require your Firebase
project and were deliberately never invented:

| Missing item | Required for | Notes |
| --- | --- | --- |
| `backend/.env` | Local backend run | Only `.env.example` exists |
| `frontend/.env` | Local frontend run | Only `.env.example` exists |
| `FIREBASE_PROJECT_ID` value | Any Firebase/Firestore feature | Template empty |
| Service-account credentials | Auth Admin + Firestore | Use `FIREBASE_CREDENTIALS_JSON` on Render |
| `VITE_FIREBASE_*` values | Browser Firebase Auth | Public values only |
| `.firebaserc` | Firebase CLI convenience | **No project alias is set** |
| Deployed rules/indexes | Live Firestore | Files exist, never deployed |
| Real Firestore database | Live data | Not created |
| Authorized domains | Production Auth | Not configured |
| AI key/model | Live AI answers | Not needed for Firebase audit |

Minor template/typing gaps (not runtime failures):
- `frontend/src/vite-env.d.ts` declares only `VITE_API_BASE_URL`; the other
  `VITE_FIREBASE_*` / `VITE_AUTH_MODE` names are untyped (Vite's index signature
  still lets `tsc` pass).
- `firebase.json` has no `emulators` block; CLI defaults (9099/8080) match the
  documented values, so this is optional.
- `VITE_FIREBASE_STORAGE_BUCKET` and `VITE_FIREBASE_MEASUREMENT_ID` are **not**
  used by this app and are correctly absent.

---

## 3. Exact Firebase Console Setup Steps

1. **Create the project:** <https://console.firebase.google.com> → *Add project*.
   Note the **Project ID** (not the display name).
2. **Enable Email/Password:** *Build → Authentication → Get started → Sign-in
   method → Email/Password → Enable → Save*. Do not enable "Email link" unless
   you also change the code.
3. **Register the web app:** *Project settings → General → Your apps → Web (`</>`)*.
   Copy `apiKey`, `authDomain`, `projectId`, `appId`,
   `messagingSenderId`. These are public identifiers.
4. **Create Firestore:** *Build → Firestore Database → Create database → Native
   mode → choose a region near your users*. Use the default database, or create a
   named database and set `FIRESTORE_DATABASE` to its exact ID.
5. **Generate a service account:** *Project settings → Service accounts →
   Generate new private key*. Keep the JSON file private. This is the only
   credential the backend needs.
6. **Authorized domains:** *Authentication → Settings → Authorized domains*.
   Add `localhost`, your Vercel production domain, and any preview domains.
7. **Deploy rules/indexes** after installing the Firebase CLI and logging in:
   ```powershell
   cd "D:\Web Project\FixQuest_AI"
   firebase login
   firebase deploy --only firestore:rules,firestore:indexes --project <your-project-id>
   ```
   (No `.firebaserc` exists, so `--project` is required.)
8. **Optional local emulators:**
   ```powershell
   cd "D:\Web Project\FixQuest_AI"
   firebase emulators:start --project demo-fixquest --only auth,firestore
   ```
9. **Optional:** restrict the browser API key in Google Cloud Console → *APIs &
   Services → Credentials* (HTTP referrers: your domains). The web API key is not
   a secret, but restriction is good practice.

---

## 4. Environment Variable Names and Locations

### Backend (`backend/.env`, Render environment)

| Variable | Purpose | Status |
| --- | --- | --- |
| `FIREBASE_PROJECT_ID` | Firebase project ID | Required |
| `FIREBASE_CREDENTIALS_JSON` | Service-account JSON, single line (preferred for Render) | Required, choose one |
| `FIREBASE_CREDENTIALS_PATH` | Path to service-account JSON outside the repo | Alternative |
| `GOOGLE_APPLICATION_CREDENTIALS` | ADC file path | Alternative |
| `FIREBASE_AUTH_EMULATOR_HOST` | `127.0.0.1:9099` (dev only, no scheme) | Dev only |
| `FIREBASE_CHECK_REVOKED` | Extra revocation check per request | Default `false` |
| `FIREBASE_ENABLE_LEGACY_LINKING` | Link legacy accounts during dual login | Default `true` |
| `AUTH_MODE` | `legacy`, `dual`, `firebase` | Default `legacy`; do not change yet |
| `DATA_BACKEND` | `mongodb`, `firestore` | Default `mongodb`; do not change yet |
| `FIRESTORE_DATABASE` | Database ID | Default `(default)` |
| `FIRESTORE_EMULATOR_HOST` | `127.0.0.1:8080` (dev only, no scheme) | Dev only |
| `FIRESTORE_CONVERSATION_LIMIT` | Retention cap | Default `10` |
| `SECRET_KEY` | Legacy JWT signing and settings guard | Required in production |
| `FRONTEND_URL` | Allowed CORS origin(s) | Required |
| `ENVIRONMENT` | `development` / `production` | Set `production` on Render |

### Frontend (`frontend/.env`, Vercel build environment)

| Variable | Purpose | Status |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Backend URL including `/api` | Required |
| `VITE_AUTH_MODE` | Must match backend | Default `legacy` |
| `VITE_FIREBASE_API_KEY` | Public web API key | Required for Firebase auth |
| `VITE_FIREBASE_AUTH_DOMAIN` | `<project>.firebaseapp.com` | Required for Firebase auth |
| `VITE_FIREBASE_PROJECT_ID` | Must equal backend project ID | Required for Firebase auth |
| `VITE_FIREBASE_APP_ID` | Web app ID | Required for Firebase auth |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Optional public sender ID | Optional |
| `VITE_FIREBASE_AUTH_EMULATOR_URL` | `http://127.0.0.1:9099` (dev only, with scheme) | Dev only |

Frontend and backend project IDs are designed to be the same value, but they are
independent variables on separate deploys and **nothing enforces equality at
runtime**. A mismatch produces `401` token-verification failures.

---

## 5. Public vs Private Values

**Public (safe in the browser bundle):**
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_API_BASE_URL`

The Firebase web API key identifies the project; it is not an authorization
secret. Restrict it to authorized domains/referrers.

**Private (backend only, never in `VITE_*`, docs, or Git):**
- Service-account JSON / private key, `FIREBASE_CREDENTIALS_PATH`,
  `GOOGLE_APPLICATION_CREDENTIALS`
- `SECRET_KEY`
- `AI_API_KEY`
- `MONGODB_URI`
- Any database passwords

---

## 6. Secure Service-Account Setup

1. Generate the key in *Project settings → Service accounts*; download it once.
2. Store the file **outside the repository** (e.g.
   `C:\Users\<you>\secrets\fixquest-firebase.json`) and point
   `FIREBASE_CREDENTIALS_PATH` at it for local runs.
3. On Render, paste the JSON as a **single-line** secret named
   `FIREBASE_CREDENTIALS_JSON` (escape newlines inside the private key as `\n` if
   your dashboard requires it). Never commit it or paste it into chat.
4. Do not reuse a personal Google account key; use a dedicated service account.
5. Grant the minimum roles needed: Firebase Admin SDK access plus Cloud Datastore
   access (the default Firebase service account is sufficient). Avoid Owner.
6. Rotate/delete the key immediately if it is ever exposed; keep `.gitignore`
   patterns in place (`*firebase-adminsdk*.json`, `*service-account*.json`,
   `serviceAccount*.json`).
7. The backend uses the same credentials for Auth and Firestore; one key is enough.

---

## 7. Enable Email/Password Authentication

1. Firebase Console → *Authentication* → *Sign-in method* → *Email/Password* →
   **Enable** → Save.
2. Keep the built-in password policy or tighten it; the app enforces at least 8
   characters client-side.
3. The backend's Admin SDK creates users with a password (`/auth/register`), and
   the browser signs in with `signInWithEmailAndPassword`; both require this
   provider to be enabled.
4. Forgot-password mail requires the authorized domains from section 9 and a
   configured email template (default is fine for testing).
5. Do not enable anonymous or phone sign-in; the code does not use them.

---

## 8. Create or Verify Firestore

1. *Build → Firestore Database → Create database* (if none exists).
2. Choose **Native mode** (the code uses the native SDK, not Datastore mode).
3. Choose a region close to the Render region; the region cannot be changed later.
4. Use the `(default)` database unless you deliberately created a named one. If
   named, set `FIRESTORE_DATABASE` to the exact database ID shown in the console.
5. Verify the backend principal can read/write (Admin SDK / service account).
6. Deploy `firestore.rules` and `firestore.indexes.json` (section 3, step 7).
   Rules deny all browser access by design; the backend uses the Admin SDK, which
   bypasses rules.
7. Do not create collections manually; the app creates documents lazily.

---

## 9. Authorized Domains

*Authentication → Settings → Authorized domains* must include:
- `localhost` (usually present by default) for local development;
- your Vercel production domain, e.g. `fixquest-ai.vercel.app`;
- every Vercel preview domain you actually use (or use a custom domain);
- any custom domain used for the app.

Password-reset links and some Auth operations fail on unlisted domains.

---

## 10. Code-Level Problems Discovered

Reported separately as requested; **nothing was changed** during the Step 1
audit. Status below reflects the Step 2 fixes:

| Finding | Step 2 status |
| --- | --- |
| A. Technician indexes missing `created_at` | **Fixed** — `created_at ASC` added to all three technician indexes; JSON regression test added. |
| B. Startup skipped Firebase for `DATA_BACKEND=firestore` + `AUTH_MODE=legacy` | **Fixed** — initialization now runs for Firestore even in legacy auth mode; accurate log message. |
| C. Firestore emulator alone skipped Auth credentials | **Fixed** — only the Auth emulator enables credential-less init; Firestore emulator with real Auth uses credentials. |
| D. Incomplete frontend Firebase config fell back silently | **Fixed** — clear configuration error on auth pages and in auth actions. |
| E. Readiness did not prove Firestore connectivity | **Fixed** — `ping()` performs one lightweight read of `_readiness/probe`; failures return safe `503`. |
| F. Missing TypeScript env declarations | **Fixed** — all Firebase `VITE_*` variables declared in `src/vite-env.d.ts`. |
| G. Login session text outdated for Firebase mode | **Fixed** — login notice is conditional on legacy vs Firebase-backed sessions. |

### A. `firestore.indexes.json` — technician indexes are incomplete (fixed in Step 2)
`FirestoreTechnicianRepository.list_technicians()` queries:
`order_by("name").order_by("created_at")` with optional `is_active` /
`service_categories array_contains` filters. The three declared technician
indexes end at `name` and omit `created_at`. Firestore requires every ordered
field in a composite index, so the technician directory will likely fail on a
real project with `FAILED_PRECONDITION: The query requires an index`, even with
no filters. The fake backend used by tests does not enforce indexes, so tests
cannot catch this. Fix by adding `created_at ASC` after `name` in all three
technician indexes (and verifying the exact index the console suggests).

### B. Startup skips Firebase when `DATA_BACKEND=firestore` but `AUTH_MODE=legacy`
`main.py` treats Firestore as requiring Firebase (`use_firebase = ... or
use_firestore`), but `initialize_firebase_if_configured()` returns `False`
immediately when `AUTH_MODE=legacy`. Firestore still initializes lazily on the
first request, so this is not fatal, but startup logs a misleading "not ready"
warning and readiness can report `auth: ok` for a legacy-auth deployment.

### C. Emulator handling ignores real credentials whenever either emulator is set
In `FirebaseAuthService._initialize()`, `if emulator_host or firestore_emulator:
return initialize_app(options=options)`. If only `FIRESTORE_EMULATOR_HOST` is set
while real Firebase Auth is intended, the Admin SDK initializes with no
credentials, so Auth admin operations (create/update/delete user, custom token)
fail. Mixed real-Auth + emulator-Firestore development is not supported. Using
both emulators (the documented setup) works.

### D. Frontend silently falls back to legacy auth on incomplete Firebase config
`isFirebaseAuthEnabled()` returns `False` when `VITE_AUTH_MODE` is `dual`/
`firebase` but a `VITE_FIREBASE_*` value is missing. The UI then uses the legacy
login path. With a backend in `AUTH_MODE=firebase`, login returns
`400 "password login is disabled"` instead of a clear "Firebase web config is
missing" error. With `dual`, it may work but hides the misconfiguration. A
fail-fast configuration error would be safer.

### E. Readiness does not prove Firestore connectivity
`/health/ready` constructs the Firestore client but performs no query/network
call. Client construction can succeed with unreachable Firestore, so a green
readiness response does not guarantee live connectivity.

### F. Minor typing gap
`frontend/src/vite-env.d.ts` declares only `VITE_API_BASE_URL`; the Firebase
variables are not typed explicitly. No compile error today, but typos would not
be caught.

### G. Minor UI text inconsistency
The login page says the session "ends when the page is reloaded". That is true for
legacy JWT mode, but in Firebase mode `browserLocalPersistence` restores the
session on reload.

No configuration value is currently wrong because no real values have been
supplied yet; the issues above are code/template readiness issues that will
matter as soon as a real project is connected.

---

## 11. Exact Next Steps for Connecting Firebase Locally

1. Copy templates:
   ```powershell
   cd "D:\Web Project\FixQuest_AI\backend"
   Copy-Item .env.example .env
   cd "..\frontend"
   Copy-Item .env.example .env
   ```
2. In `backend/.env`, set:
   - `FIREBASE_PROJECT_ID=<project-id>`
   - `FIREBASE_CREDENTIALS_PATH=C:\path\outside\repo\service-account.json`
     (or paste the JSON into `FIREBASE_CREDENTIALS_JSON`)
   - leave `AUTH_MODE=legacy` and `DATA_BACKEND=mongodb` for this step
3. In `frontend/.env`, set the five public `VITE_FIREBASE_*` values from the web
   app registration and leave `VITE_AUTH_MODE=legacy`.
4. Verify backend Firebase initialization without switching modes:
   ```powershell
   cd "D:\Web Project\FixQuest_AI\backend"
   .\.venv\Scripts\python.exe -c "from app.core.firebase import get_firebase_auth_service; print(get_firebase_auth_service().app.project_id)"
   ```
   This should print your project ID. If it raises, the credentials/path are
   wrong; do not print the credentials themselves.
5. Optional emulator route instead of a real key: start
   `firebase emulators:start --project demo-fixquest --only auth,firestore`, then
   set the two backend emulator hosts and the frontend emulator URL. Any dummy
   non-empty `VITE_FIREBASE_*` values work with the emulator, and the project ID
   must match.
6. When you are ready to switch (not part of this audit), change **both** sides
   together: `AUTH_MODE=dual` first (safest), then `firebase`; `DATA_BACKEND`
   only after a reviewed migration dry run.
7. Deploy rules/indexes before any Firestore-backed request:
   `firebase deploy --only firestore:rules,firestore:indexes --project <id>`.

---

## Manual Firebase Console Checklist

- [ ] Create Firebase project; record the **Project ID**
- [ ] Enable **Email/Password** provider
- [ ] Register a **Web app**; copy `apiKey`, `authDomain`, `projectId`, `appId`,
      `messagingSenderId`
- [ ] Create **Firestore Native** database (default, or note the named database ID)
- [ ] Generate a **service-account private key**; store it outside the repo
- [ ] Add **authorized domains**: `localhost`, Vercel production, previews
- [ ] Deploy **`firestore.rules`** and **`firestore.indexes.json`**
- [ ] (Recommended) Restrict the web API key to your domains
- [ ] Put backend values in `backend/.env` / Render secrets
- [ ] Put frontend public values in `frontend/.env` / Vercel env
- [ ] Confirm `VITE_FIREBASE_PROJECT_ID` equals `FIREBASE_PROJECT_ID`
- [ ] Confirm rules/index deploy output shows success
- [ ] Wait for composite indexes to finish building before testing technician
      filtering

**Stop point:** configuration audit only. No mode switch, migration, deployment,
commit, or push was performed.
