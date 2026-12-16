# FixQuest AI — Firebase Migration Tracker

> Active project: `D:\Web Project\FixQuest_AI`.
> MongoDB source snapshot: `D:\FixQuest_AI_mongodb` (never modified by migration
> work; contains source only, not database records).

## Phase status

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Baseline audit, roadmap, risks, Firebase prerequisites | Complete (plan only) |
| 1 | Firebase foundation + authentication | Complete (verified) |
| 2 | Firestore data layer + conversation retention | Complete (verified) |
| 3 | Full application integration + conversation UI (this phase) | Complete (verified; awaiting Phase 4 approval) |
| 4 | Data migration dry run and parity checks | Tooling complete; staging run pending |
| 5 | Cutover and MongoDB removal | Not started |

## Phase 1 — Firebase foundation and authentication

### Implemented

- Backend Firebase Admin wrapper (`app/core/firebase.py`):
  - Lazy initialization, so importing the app and running legacy tests does not
    require Firebase credentials.
  - Service-account loading from JSON env, file path, or Application Default
    Credentials; Auth emulator support.
  - Safe error types: configuration, invalid token, user conflict, service
    unavailable.
  - ID-token verification, user create/update/delete, custom token creation,
    token revocation, disabled-user support.
- Configuration (`app/core/config.py`):
  - `AUTH_MODE=legacy|dual|firebase` (default `legacy`).
  - `FIREBASE_*` settings and startup validation.
  - Production guard: project + credentials required for `dual`/`firebase`;
    emulator refused; weak secrets and wildcard CORS still refused.
- Dual authentication:
  - `get_current_user` accepts a Firebase ID token or legacy JWT, routed by
    token type but always verified by the correct verifier.
  - `auth_identities/{firebase_uid}` maps Firebase UIDs to the existing stable
    `users._id`.
  - `POST /auth/register` creates Firebase user + MongoDB profile + mapping,
    with compensating rollback.
  - `POST /auth/login` keeps Argon2 login in `dual` mode and returns a Firebase
    custom token; `firebase` mode disables password login.
  - `POST /auth/logout` stateless `204`.
  - Password reset via Firebase client `/forgot-password`; password change via
    Firebase reauthentication with dual-mode Argon2 sync.
- Demo accounts:
  - `users.is_demo`, `serialize_user`, admin schema/UI badge.
  - `require_admin` rejects demo users even if role is tampered with.
  - Admin promotion of demo accounts is blocked.
  - `scripts/seed_demo_account.py` provisions from environment values.
- Frontend:
  - Firebase Web SDK config + lazy Auth initialization
    (`src/lib/firebase/config.ts`).
  - Auth wrappers (`src/lib/auth/firebaseAuth.ts`) with safe error mapping.
  - `AuthProvider` supports legacy, dual fallback, and Firebase-only flows;
    local persistence; Firebase auth-state restoration after refresh.
  - Login, registration, logout, forgot-password page, profile password change,
    demo badge, and demo-safe admin route guard.
- Tests:
  - Backend: fake Admin SDK integration tests, configuration/startup guards,
    registration rollback, identity mapping, inactive/demo authorization,
    invalid/expired tokens, service outage, mode restrictions.
  - Frontend: Firebase config, auth provider restore/login/dual fallback/logout,
    password reset, and existing legacy auth tests unchanged.
- Documentation: `docs/auth.md`, `docs/deployment.md`, `.env.example` files.

### Not implemented in Phase 1 (deliberately)

- Any Firestore collection migration or repository rewrite.
- Conversations/message storage and the 10-conversation retention transaction.
- Removal of MongoDB, PyMongo, Argon2, or legacy JWT.
- Deletion of any existing feature or AI behavior.
- Real Firebase project provisioning (credentials are supplied externally).

### Required external inputs

- Firebase project ID.
- Backend service-account JSON (secret manager only) or ADC.
- Firebase Web app configuration (public identifiers).
- Decision on Spark vs Blaze for production (backups/export/PITR).

### Verification results

All verification was run locally on 2026-12-14 with no production credentials:

- Backend: `python -m pytest -q` → **226 passed** (1 unrelated Starlette
  deprecation warning).
- Backend: `python -m compileall -q app tests scripts` → **OK**.
- Frontend: `npm run typecheck` (`tsc -b --noEmit`) → **clean**.
- Frontend: `npx vitest run --maxWorkers=1` → **92 passed** across 17 files.
- Frontend: `npm run build` (`tsc -b && vite build`) → **success** (only a
  bundle-size advisory, no errors).
- Installed dependency versions: `firebase-admin==7.1.0`, `firebase@13.5.0`,
  `cryptography==51.0.1`.

The legacy `AUTH_MODE=legacy` default is untouched: existing backend and
frontend suites pass unchanged, and `/health/ready` keeps its exact legacy
payload. Firebase paths are exercised with an in-memory fake Admin SDK and
mocked Web SDK, so no real Firebase project or credentials were needed.

### Still pending (requires external setup, not code)

- Manual Auth emulator smoke test once a Firebase project/emulator exists.
- Real Firebase Console configuration: create project, enable Email/Password,
  add authorized domains and password policy, create a least-privilege service
  account, decide Spark vs Blaze for production backups.

## Phase 2 — Firestore data layer and conversation retention

### Implemented

- Reversible backend switch: `DATA_BACKEND=mongodb|firestore` (default
  `mongodb`). Production validation requires Firebase credentials for
  `firestore`, refuses the emulator in production, and keeps the legacy path
  untouched.
- Firestore foundation:
  - `app/db/firestore_backend.py` — typed `DocumentBackend` protocol plus a
    Google Firestore adapter with native filters, ordering, pagination, and
    transactions. Unsupported Mongo operators are rejected rather than imitated.
  - `app/core/firestore.py` — lazy client provider reusing the Phase 1 Firebase
    Admin app and credentials.
- Eight-collection repository migration (`app/repositories/firestore_repositories.py`):
  users, auth identities, appliances, diagnoses, maintenance tasks, warranties,
  technicians, feedback, and audit logs now have Firestore implementations with
  the same public methods as the PyMongo repositories.
- Admin statistics no longer use raw PyMongo: `get_stats_repository()` selects a
  `StatsRepository` (Mongo) or `FirestoreStatsRepository` (collection-group
  counts).
- Data model:
  - Shared records at the top level; owner-scoped records in
    `users/{uid}/<collection>` subcollections.
  - `unique_keys` transactional uniqueness for email, feedback-per-diagnosis,
    and technician seed keys (Firestore has no unique indexes).
  - Stable document ids (existing 24-hex `_id` / Firebase UID) preserve API
    contracts and relationships.
- Conversation retention:
  - New `/api/v1/conversations` routes and service (create, list, read, message,
    delete).
  - Firestore implementation performs count → delete-oldest → create in one
    transaction, so concurrent requests cannot exceed the cap.
  - MongoDB bridge enforces the same cap with a per-owner lock.
  - Owner isolation is structural (per-user subcollections) and verified by
    tests; demo accounts use the same cap.
  - List responses expose `retention_limit` and `retention_notice`; the
    diagnosis history page shows the retention notice.
- Migration tooling:
  - `backend/scripts/migrate_to_firestore.py` — idempotent, non-destructive
    MongoDB → Firestore copy with `--apply`, `--overwrite`, `--report`, per
    collection counts, conflict reporting, and missing-document validation.
- Operations:
  - `firestore.rules` denies all direct client access (Admin SDK bypasses rules;
    backend still enforces authz).
  - `firestore.indexes.json` + `firebase.json` declare every composite index the
    repositories require.
  - `docs/firestore-data-model.md` documents the layout, uniqueness strategy,
    retention, indexes, configuration, and migration procedure.
- Tests:
  - `tests/test_firestore_repositories.py` — API-contract parity for auth,
    appliances, diagnoses/feedback, maintenance recurrence, warranties,
    technicians, and admin stats on the Firestore backend.
  - `tests/test_conversations.py` — retention eviction order, 10-record cap,
    owner isolation, message round-trip, concurrency, demo retention.
  - `tests/test_migration.py` — full-collection copy, idempotent rerun, dry run,
    conflict skip/overwrite.
  - `tests/fakes/firestore.py` — serializing in-memory backend for CI without
    Firebase credentials.

### Verification results

Run locally on 2026-12-14 with no production credentials:

- `python -m pytest -q` → **241 passed** (1 unrelated Starlette deprecation
  warning).
- `python -m compileall -q app tests scripts` → **OK**.
- Frontend `npm run typecheck` → **clean**.
- Frontend `npx vitest run --maxWorkers=1` → **92 passed** (17 files).
- Frontend `npm run build` → **success** (bundle-size advisory only).
- No production Firebase/MongoDB credentials were used; Firestore paths are
  exercised through the in-memory backend and migration tests through
  `mongomock`.

### Deliberately not done in Phase 2

- No deployment, no data migration against a real database, no production
  credentials, no Firestore/Auth emulator smoke test.
- MongoDB repositories, `DATA_BACKEND=mongodb`, Argon2, and legacy JWT remain
  available for rollback.
- No conversation chat UI (Phase 3); the API and retention notice are ready.
- No change to AI behavior, API response shapes, or authorization rules.
- Phase 3 has not been started.

### Required external inputs before Phase 3/cutover

- Firebase project, Email/Password provider, authorized domains.
- Least-privilege service account; Spark vs Blaze decision.
- Staging migration run and count/sample parity review.
- Index deployment (`firebase deploy --only firestore:rules,firestore:indexes`).

## Phase 3 — Full application integration and functionality

### Implemented

- **Authentication/session**: Firebase Auth now uses `browserLocalPersistence`
  so the signed-in state is restored after a refresh (Phase 1 had deliberately
  used in-memory persistence). `onIdTokenChanged` keeps the in-memory API token
  current, and the global 401 handler still ends the session cleanly. Legacy JWT
  sessions remain memory-only by design.
- **AI troubleshooting conversations**:
  - New frontend module: `/app/conversations` (history, retention notice,
    delete with confirmation) and `/app/conversations/:id` (message thread,
    continue, structured guidance, delete).
  - `POST /api/v1/conversations/{id}/exchange` runs the existing validated,
    safety-screened AI pipeline with the conversation category and a compact
    tail of prior messages as context. It saves the user message, assistant
    message, and an owner-scoped diagnosis record only after validation.
  - Assistant messages expose `ai_response`, `urgency`, `safety_flags`,
    `ai_generated`, and `diagnosis_id`; the linked diagnosis supports the
    existing feedback endpoint.
  - Provider unavailability returns `503 AI_UNAVAILABLE` and saves nothing.
    Hazardous input can still return deterministic safety-only guidance.
- **Retention**: the Phase 2 implementation is unchanged and reused (no second
  cap): transactional count/delete-oldest/create, owner-scoped, demo accounts
  included, latest 10 listed.
- **Existing modules verified end-to-end against the Firestore backend**:
  appliances (CRUD, archive, search/filter, pagination, ownership), diagnoses +
  feedback, maintenance (create/edit/complete/skip/reopen/recurrence via the
  existing status update and `/complete`), warranties (status, edit, soft
  delete, metadata-only documents), technician directory/admin management,
  admin stats/users/feedback/audit logs with backend role checks.
- **Frontend UX**: conversation navigation entry, loading/empty/error states,
  confirmation before deletes, retention notice, honest AI/config errors,
  accessible labels and structured advisory rendering. No redesign.

### Not changed / deliberately retained

- No direct frontend Firestore access; FastAPI remains the only gateway.
- No feature removed, no AI behavior changed, no deployment, no commits.
- MongoDB repositories, Argon2, and legacy JWT remain as the rollback path
  (`DATA_BACKEND=mongodb`, `AUTH_MODE=legacy` defaults).
- Phase 4 has not been started.

### Verification results

Run locally on 2026-12-14 without production credentials:

- Backend `python -m compileall -q app tests scripts` → **OK**.
- Backend `python -m pytest -q` → **244 passed** (1 unrelated Starlette
  deprecation warning). New: conversation exchange, ownership isolation, and
  unavailable-provider behavior.
- Frontend `npm run typecheck` → **clean**.
- Frontend `npx vitest run --maxWorkers=1` → **96 passed** across 18 files
  (new conversation list/detail/exchange/error/delete tests).
- Frontend `npm run build` → **success** (bundle-size advisory only).

### Remaining integration issues

- No live Firebase project/Firestore emulator, so real Firestore and Auth flows
  have not been smoke-tested; CI uses the in-memory backend and mocked Web SDK.
- Exchange writes the diagnosis and two messages in separate operations; a
  failure between them can leave partial state.
- ID-token refresh relies on the SDK callback; a request racing token expiry can
  still receive one 401 and end the session.
- Conversation title/category are fixed at creation; only the latest 10 are
  reachable by design.
- Migration against real data and index deployment remain pending (Phase 4).

## Invariants that must survive later phases

- FastAPI remains the only data gateway; Firestore client rules deny all direct
  client access.
- Owner isolation on every read/write; cross-account access returns `404`.
- AI provider keys remain backend-only; no fabricated AI output on failure.
- Demo users can never become administrators.
- Diagnoses, appliances, maintenance, warranties, feedback, technicians, and
  audit logs are not subject to the conversation retention cap.
- The separate MongoDB source snapshot and any database backup remain untouched.
