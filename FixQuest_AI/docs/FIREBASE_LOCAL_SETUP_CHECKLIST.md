# FixQuest AI — Local Firebase Setup Checklist (Step 3)

Date: 2026-12-17
Scope: prepare the existing checkout to connect to a real Firebase project
locally **without changing application defaults or creating credentials**.

> **Current state — nothing configured yet:** no `backend/.env`, no
> `frontend/.env`, no service-account file, no `.firebaserc`, and no Firebase
> project ID exist in this checkout. `AUTH_MODE=legacy` and
> `DATA_BACKEND=mongodb` remain the defaults and were not changed. No Firebase
> project was created, no key was generated, nothing was deployed or migrated,
> and nothing was committed or pushed.
>
> All values below are placeholders in angle brackets. Never paste real private
> keys, `.env` values, or service-account JSON into documentation, chat, or Git.

---

## 1. Verified Firebase Environment Variable Table

Verified against `backend/app/core/config.py`,
`backend/app/core/firebase.py`, `backend/app/core/firestore.py`,
`backend/app/routes/health.py`, `frontend/src/lib/firebase/config.ts`,
`frontend/src/lib/auth/AuthContext.tsx`, and both `.env.example` files (Step 2
state). Names in the templates match the code exactly.

### Backend — `backend/.env` (local) / Render environment (future deployment)

| Variable | Purpose | Secret? | Template default | Required now? |
| --- | --- | --- | --- | --- |
| `AUTH_MODE` | `legacy` \| `dual` \| `firebase` | No | `legacy` | Keep `legacy` for this step |
| `DATA_BACKEND` | `mongodb` \| `firestore` | No | `mongodb` | Keep `mongodb` for this step |
| `FIREBASE_PROJECT_ID` | Firebase project ID (shared with Firestore) | No (identifier) | empty | Collect now; required for Firebase/Firestore work |
| `FIREBASE_CREDENTIALS_JSON` | Service-account JSON as one env value | **Yes** | empty | For Render/secret managers; local runs prefer the path variable |
| `FIREBASE_CREDENTIALS_PATH` | Path to service-account JSON file | **Yes** (points to key) | empty | Local preferred; may point outside the repo |
| `GOOGLE_APPLICATION_CREDENTIALS` | ADC file path (alternative) | **Yes** (points to key) | empty | Optional alternative to the path variable |
| `FIREBASE_AUTH_EMULATOR_HOST` | Auth emulator `host:port`, no scheme | No | empty | Dev only, e.g. `127.0.0.1:9099`; refused in production |
| `FIREBASE_CHECK_REVOKED` | Extra revoked-token check per request | No | `false` | Optional |
| `FIREBASE_ENABLE_LEGACY_LINKING` | Lazy Firebase linking on dual-mode legacy login | No | `true` | Optional |
| `FIRESTORE_DATABASE` | Firestore database ID | No | `(default)` | Only when using a named database |
| `FIRESTORE_EMULATOR_HOST` | Firestore emulator `host:port`, no scheme | No | empty | Dev only, e.g. `127.0.0.1:8080`; refused in production |
| `FIRESTORE_CONVERSATION_LIMIT` | Per-account conversation cap | No | `10` | Leave default |

Credential precedence in `FirebaseAuthService._initialize()`:
`FIREBASE_CREDENTIALS_JSON` → `FIREBASE_CREDENTIALS_PATH` →
`GOOGLE_APPLICATION_CREDENTIALS` → Auth emulator (credential-less only when
`FIREBASE_AUTH_EMULATOR_HOST` is set). A Firestore emulator alone does **not**
replace Auth credentials.

Related non-Firebase backend settings: `SECRET_KEY` (still required to be strong
by production validation even in Firebase mode), `FRONTEND_URL`, `AI_API_KEY`,
`AI_MODEL` — see `docs/ENVIRONMENT_SETUP_GUIDE.md`.

### Frontend — `frontend/.env` (local) / Vercel build environment (future)

| Variable | Purpose | Secret? | Template default | Required now? |
| --- | --- | --- | --- | --- |
| `VITE_AUTH_MODE` | `legacy` \| `dual` \| `firebase`; must match backend | No | `legacy` | Keep `legacy` for this step |
| `VITE_FIREBASE_API_KEY` | Public Firebase Web API key | No (public identifier) | empty | Collect now; required when Firebase is enabled |
| `VITE_FIREBASE_AUTH_DOMAIN` | Public Auth domain, `<project>.firebaseapp.com` | No | empty | Collect now; required when Firebase is enabled |
| `VITE_FIREBASE_PROJECT_ID` | Must equal backend `FIREBASE_PROJECT_ID` | No | empty | Collect now; required when Firebase is enabled |
| `VITE_FIREBASE_APP_ID` | Public Web app ID | No | empty | Collect now; required when Firebase is enabled |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Public sender ID | No | empty | Optional |
| `VITE_FIREBASE_AUTH_EMULATOR_URL` | Auth emulator URL **with** `http://` | No | empty | Dev only, e.g. `http://127.0.0.1:9099` |
| `VITE_API_BASE_URL` | Backend base including `/api` | No | `http://127.0.0.1:8000/api` | Keep local default |

**Public vs private:** all `VITE_FIREBASE_*` values are public Web-app
identifiers (safe in the browser bundle; the API key is not an authorization
secret and can be restricted by domain). Service-account JSON/private keys,
`SECRET_KEY`, `AI_API_KEY`, and `MONGODB_URI` are private backend-only secrets
and must never appear in `VITE_*` variables.

### Emulator behavior (verified in current code)

| Configuration | Result |
| --- | --- |
| `FIREBASE_AUTH_EMULATOR_HOST` set (with or without Firestore emulator) | Admin SDK initializes without service-account keys |
| Both Auth and Firestore emulator hosts set | Both emulators work without credentials |
| Only `FIRESTORE_EMULATOR_HOST` set, real credentials configured | Auth uses real credentials; Firestore SDK targets the emulator |
| Only `FIRESTORE_EMULATOR_HOST` set, no credentials | Fails with a safe `FirebaseConfigError`; Auth is **not** initialized unauthenticated |
| Any emulator host in `ENVIRONMENT=production` | Refused by production validation |

`VITE_AUTH_MODE=dual`/`firebase` with missing Web config now shows a clear
configuration error (and refuses auth actions) instead of falling back to legacy.
Legacy mode is unaffected and requires no Firebase values.

---

## 2. Values to Collect from Firebase Console

Collect these manually from your own Firebase project; none are stored in this
repository.

| # | Console location | Value to collect | Goes to |
| --- | --- | --- | --- |
| 1 | Project settings → General → **Project ID** | Project ID (not display name) | Backend `FIREBASE_PROJECT_ID` **and** frontend `VITE_FIREBASE_PROJECT_ID` (must be identical) |
| 2 | Project settings → General → Your apps → **Web app** (`</>`) | `apiKey` | `VITE_FIREBASE_API_KEY` (public) |
| 3 | Same Web app config | `authDomain` | `VITE_FIREBASE_AUTH_DOMAIN` (public) |
| 4 | Same Web app config | `projectId` | `VITE_FIREBASE_PROJECT_ID` (public; must match #1) |
| 5 | Same Web app config | `appId` | `VITE_FIREBASE_APP_ID` (public) |
| 6 | Same Web app config | `messagingSenderId` | `VITE_FIREBASE_MESSAGING_SENDER_ID` (optional, public) |
| 7 | Project settings → **Service accounts** → Generate new private key | Service-account JSON (private!) | Save outside the repo; path → `FIREBASE_CREDENTIALS_PATH` locally; full JSON single line → `FIREBASE_CREDENTIALS_JSON` on Render |
| 8 | Build → **Firestore Database** | Database ID | `FIRESTORE_DATABASE`; use `(default)` unless you created a named database |
| 9 | Authentication → **Sign-in method** | Enable **Email/Password** | No variable; required for password registration/login |
| 10 | Authentication → Settings → **Authorized domains** | Add `localhost` and later Vercel domains | No variable; required for production auth/password reset |
| 11 | Firebase CLI / `.firebaserc` | None currently | Pass `--project <your-project-id>` to CLI commands (no `.firebaserc` exists) |

Do not collect or copy: Admin SDK private keys into frontend variables, web
config into backend secrets unnecessarily, or any secret into documentation.

---

## 3. Local File and Variable Mapping

No local `.env` files were created in this step. When you choose to create them
manually, copy the existing templates (never commit the copies):

### Backend — `D:\Web Project\FixQuest_AI\backend\.env`

Start from `backend/.env.example` and fill:

```env
# Keep the current defaults during local preparation:
AUTH_MODE=legacy
DATA_BACKEND=mongodb
FIRESTORE_DATABASE=(default)

# Firebase project and local credential file:
FIREBASE_PROJECT_ID=<your-project-id>
FIREBASE_CREDENTIALS_PATH=C:/Users/<you>/secrets/fixquest/service-account.json
# Leave FIREBASE_CREDENTIALS_JSON empty locally (use it on Render instead).
# Keep emulator hosts empty unless you intentionally start the emulators.
```

- `FIREBASE_CREDENTIALS_PATH` may point anywhere the backend process can read,
  including **outside** the repository. The code passes the value directly to
  `google.oauth2.service_account`/Firebase Admin `credentials.Certificate`; there
  is no repository-containment check. Use forward slashes (or an absolute path)
  to avoid `.env` escape issues.
- An existing repository rule: service-account files saved **outside** the repo
  are not touched by Git at all. If you must keep one inside the working tree,
  use a name matching `.gitignore` (`*firebase-adminsdk*.json`,
  `*service-account*.json`, `serviceAccount*.json`), though outside is safer.
- `GOOGLE_APPLICATION_CREDENTIALS` is an alternative to the path variable; do
  not set both unless intentional.

### Frontend — `D:\Web Project\FixQuest_AI\frontend\.env`

Start from `frontend/.env.example` and fill:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api
VITE_AUTH_MODE=legacy
VITE_FIREBASE_API_KEY=<public-web-api-key>
VITE_FIREBASE_AUTH_DOMAIN=<your-project>.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=<your-project-id>
VITE_FIREBASE_APP_ID=<public-web-app-id>
VITE_FIREBASE_MESSAGING_SENDER_ID=<public-sender-id>
VITE_FIREBASE_AUTH_EMULATOR_URL=
```

- Vite inlines `VITE_*` at build/dev-server start; restart/rebuild after edits.
- Keep `VITE_AUTH_MODE=legacy` for now so app behavior stays unchanged even
  though the public values are already present.
- Never put the service-account JSON, private key, `SECRET_KEY`, `AI_API_KEY`,
  or `MONGODB_URI` in this file.

### Project ID matching requirement

The same Firebase project ID must appear in all four places:
1. Backend `FIREBASE_PROJECT_ID`
2. Frontend `VITE_FIREBASE_PROJECT_ID`
3. Service-account JSON `project_id` (generated from that project)
4. Web app config `projectId`

Nothing enforces this equality at runtime across the separate deploy configs. A
mismatch causes Firebase ID-token verification/audience failures (`401`). Use the
safe comparison command in section 6.

---

## 4. Git Secret Protection — Verified

`.gitignore` currently excludes:

| Secret type | Pattern(s) | Verified |
| --- | --- | --- |
| `.env` file | `.env` | Yes — line 11 |
| Environment variants | `.env.*` (template re-included by `!.env.example`) | Yes — lines 12–13 |
| Firebase Admin SDK key files | `*firebase-adminsdk*.json` | Yes — line 31 |
| Named service-account files | `*service-account*.json`, `serviceAccount*.json` | Yes — lines 32–33 |
| Private key material | `*.pem`, `*.key`, `*.p12`, `*.pfx` | Yes — lines 27–30 |
| Dumps / migration reports | `*.dump`, `*.archive`, `dump/`, `migration-report*.json` | Yes — lines 24–26, 35 |

Verification performed:
- `backend/.env` and `frontend/.env` do **not** exist currently.
- `git check-ignore -v` confirmed both `.env` paths and the service-account
  filename patterns are ignored.
- `git ls-files` shows **no** tracked `.env`, service-account, private-key, or
  credential JSON files — only `backend/.env.example` and
  `frontend/.env.example`.

Caveat: `.gitignore` does not protect a credential file whose name matches none
of the patterns, and it does not untrack an already-committed file. Keeping keys
outside the repository (as recommended) plus `git status --short` before every
commit is the reliable safeguard. Never use `git add -f` on `.env` or keys.

---

## 5. Manual Firebase Console Setup (you do this; nothing done here)

1. Go to <https://console.firebase.google.com> → **Add project** → enter your
   project name → create/select (analytics optional).
2. Open **Project settings → General** and note the **Project ID** (not the
   display name).
3. **Build → Authentication → Get started → Sign-in method → Email/Password →
   Enable → Save**. Do not enable anonymous/phone.
4. **Project settings → General → Your apps → Web (`</>`)** → register a Web app
   (nickname as desired) → copy the `firebaseConfig` fields listed in section 2.
   Skip Firebase Hosting setup (the frontend deploys to Vercel later).
5. **Build → Firestore Database → Create database → Native mode** → choose a
   region close to the backend → use the default database (or note the exact
   named database ID for `FIRESTORE_DATABASE`).
6. **Authentication → Settings → Authorized domains**: keep/add `localhost` and
   add your future Vercel production/preview domains.
7. **Project settings → Service accounts → Generate new private key** →
   download the JSON once and move it to a folder outside this repository (for
   example `C:/Users/<you>/secrets/fixquest/service-account.json`). Never commit
   it or paste it into chat.
8. Optional local emulators: install Firebase CLI, `firebase login`, then run
   `firebase emulators:start --only auth,firestore --project <your-project-id>`
   from the repository root. Set the three emulator variables documented above
   in your local `.env` files.
9. Create your own `backend/.env` and `frontend/.env` from the templates using
   sections 2–3. Keep `AUTH_MODE=legacy` and `DATA_BACKEND=mongodb` until a later
   approved cutover step.
10. Later (after approval, not now): deploy Firestore rules/indexes with
    `firebase deploy --only firestore:rules,firestore:indexes --project <your-project-id>`.

---

## 6. Safe Verification Commands

All commands below print status/booleans only — never secret values. Run from
the stated directory after you have created your local `.env` files.

### 6.1 Confirm secrets remain ignored and untracked

```powershell
cd "D:\Web Project\FixQuest_AI"
git check-ignore -v backend/.env frontend/.env
git ls-files backend/.env frontend/.env
# Expected: check-ignore shows .gitignore matches; ls-files prints nothing.
git status --short
```

### 6.2 Confirm configuration presence and modes (no values or paths printed)

```powershell
cd "D:\Web Project\FixQuest_AI\backend"
.\.venv\Scripts\python.exe -c "from app.core.config import get_settings; s=get_settings(); print('env_file_loaded=', s.auth_mode, s.data_backend); print('project_id_set=', bool(s.firebase_project_id.strip())); print('credential_source=', 'json' if s.firebase_credentials_json.strip() else 'path' if s.firebase_credentials_path.strip() else 'adc' if s.google_application_credentials.strip() else 'none'); print('emulator_auth_set=', bool(s.firebase_auth_emulator_host.strip())); print('emulator_firestore_set=', bool(s.firestore_emulator_host.strip()))"
```

Expected while prepared: `auth_mode=legacy`, `data_backend=mongodb`,
`project_id_set=True`, and a credential source of `path` (or `json`/`adc` if
that is what you chose). No credential contents are printed.

### 6.3 Confirm credential file exists and is outside the repository

```powershell
cd "D:\Web Project\FixQuest_AI\backend"
.\.venv\Scripts\python.exe -c "from pathlib import Path; from app.core.config import get_settings; s=get_settings(); raw=(s.firebase_credentials_path or s.google_application_credentials or '').strip(); p=Path(raw).expanduser() if raw else None; repo=Path.cwd().resolve().parent; print('credential_path_set=', bool(raw)); print('credential_path_exists=', bool(p and p.is_file())); print('credential_outside_repo=', bool(p and not p.resolve().is_relative_to(repo)))"
```

Expected: `credential_path_set=True`, `credential_path_exists=True`,
`credential_outside_repo=True` (when using the outside-repo layout).

### 6.4 Confirm frontend and backend project IDs match (values not printed)

```powershell
cd "D:\Web Project\FixQuest_AI\backend"
.\.venv\Scripts\python.exe -c "from pathlib import Path; from dotenv import dotenv_values; from app.core.config import get_settings; env=Path('..')/'frontend'/'.env'; fe=(dotenv_values(env).get('VITE_FIREBASE_PROJECT_ID') or '').strip() if env.is_file() else ''; be=get_settings().firebase_project_id.strip(); print('frontend_env_exists=', env.is_file()); print('backend_project_id_set=', bool(be)); print('project_ids_match=', bool(be) and bool(fe) and be == fe)"
```

Expected after setup: all three `True`. If the frontend `.env` was not created
yet, `project_ids_match=False` is expected, not an error in the app.

### 6.5 Confirm Firebase Admin can load the local configuration (no network/key print)

```powershell
cd "D:\Web Project\FixQuest_AI\backend"
.\.venv\Scripts\python.exe -c "from app.core.firebase import get_firebase_auth_service; svc=get_firebase_auth_service(); print('firebase_configured=', svc.is_configured); app=svc.app; print('firebase_admin_initialized=', app is not None)"
```

Expected: both `True`. This validates path/JSON parsing and Admin SDK
initialization only; it does not prove remote Auth/Firestore connectivity. Do
not change `AUTH_MODE` or `DATA_BACKEND` to run this. If initialization raises
`FirebaseConfigError`, fix the path/JSON; do not print the file contents when
asking for help.

### 6.6 Existing health endpoints (behavior depends on current modes)

With the backend running (`uvicorn app.main:app --reload` from `backend/`):

```powershell
curl.exe -i http://127.0.0.1:8000/api/v1/health
curl.exe -i http://127.0.0.1:8000/api/v1/health/ready
```

- `/health` is liveness and returns `200` regardless of Firebase configuration.
- With the current default `DATA_BACKEND=mongodb`, `/health/ready` checks MongoDB;
  if `MONGODB_URI` is not configured it returns `503` with
  `{"status":"degraded","database":"not_configured"}` — that is expected and is
  unrelated to Firebase readiness.
- Only when `DATA_BACKEND=firestore` (later, with approval) does `/health/ready`
  check Firebase config and perform the lightweight Firestore connectivity read
  (`_readiness/probe`); failures return a generic `503` with no internal details.
- In `legacy` auth mode `auth` is not reported separately; in `dual`/`firebase`
  readiness includes `auth` status from the Firebase settings check.

### 6.7 Optional local checks (no Firebase credentials needed)

```powershell
cd "D:\Web Project\FixQuest_AI\backend"
.\.venv\Scripts\python.exe -m compileall -q app
.\.venv\Scripts\python.exe -m pytest -q
cd "D:\Web Project\FixQuest_AI\frontend"
npm run typecheck
npx vitest run --maxWorkers=1
npm run build
```

---

## 7. Documentation Consistency Check

Reviewed against the latest code (including Step 2 fixes):

- `backend/.env.example` and `frontend/.env.example`: variable names and defaults
  match `Settings` and `import.meta.env` usage; no changes needed.
- `docs/ENVIRONMENT_SETUP_GUIDE.md`: updated to document credential precedence,
  project-ID matching, README path-as-outside-repo guidance, emulator
  credential rules, frontend fail-fast behavior, and Firestore readiness probe.
- `docs/deployment.md`: updated Firebase-required conditions to include
  `DATA_BACKEND=firestore` and to state the project-ID match requirement.
- `docs/DEPLOYMENT_GUIDE.md`: updated readiness and project-ID matching notes.
- `docs/FIREBASE_CONFIGURATION_AUDIT.md`: marked all seven Step 1 findings
  (A–G) resolved in Step 2, with this checklist linked for Step 3.
- `firebase.json`, `firestore.rules`, `firestore.indexes.json`: unchanged in
  this step; indexes include `created_at` from Step 2.

---

## 8. Remaining Blockers (before live Firebase use)

1. **Manual Firebase project** does not exist yet in this checkout's config —
   you must create it in your Google account (nothing was created here).
2. **Values not collected/configured yet** — project ID, Web app config, and
   service-account JSON path must be added by you to your local `.env` files.
3. **Email/Password provider** must be enabled manually in Firebase Console.
4. **Firestore database** must be created manually (Native mode), and named DB
   ID set if not `(default)`.
5. **Authorized domains** must be added manually (for production Vercel domain
   and `localhost`).
6. **Firestore rules and indexes** exist as files but are not deployed; the
   technician index fix only takes effect after future deployment.
7. **Live verification is still pending**: no real Firebase/Firestore connection,
   emulator smoke test, or browser E2E has been run.
8. **Mode changes are intentionally deferred**: `AUTH_MODE=legacy` and
   `DATA_BACKEND=mongodb` remain defaults; switching requires a separate
   approved step (and data migration dry run before Firestore cutover).
9. **Deployment prerequisites** (Render/Vercel secrets, `FRONTEND_URL`,
   `.firebaserc`/CLI `--project`, AI key) remain for a later approved step.

---

## Manual Console Checklist

- [ ] Create Firebase project; record **Project ID**
- [ ] Authentication → Sign-in method → enable **Email/Password**
- [ ] Register **Web app**; copy `apiKey`, `authDomain`, `projectId`, `appId`,
      `messagingSenderId`
- [ ] Create **Firestore Native** database; note ID (default or named)
- [ ] Generate a **service-account private key**; store outside the repo
- [ ] Add **authorized domains** (`localhost`, future Vercel domains)
- [ ] Create `backend/.env` manually (keep `AUTH_MODE=legacy`,
      `DATA_BACKEND=mongodb`); set `FIREBASE_PROJECT_ID` and
      `FIREBASE_CREDENTIALS_PATH`
- [ ] Create `frontend/.env` manually (keep `VITE_AUTH_MODE=legacy`); set the
      public `VITE_FIREBASE_*` values
- [ ] Confirm both project IDs are identical (safe compare command)
- [ ] Confirm `.env` and key files are ignored/untracked (`git check-ignore`,
      `git ls-files`)
- [ ] (Later, after approval) deploy `firestore.rules` and
      `firestore.indexes.json`; switch modes with a reviewed plan
- [ ] (Optional, local dev) start emulators with `--project <your-project-id>`
      and set both emulator hosts plus `VITE_FIREBASE_AUTH_EMULATOR_URL`

**Stop point:** local configuration preparation only. No `.env` created, no
Firebase project/account/key created, no mode changed, no deploy, no migration,
no commit or push.
