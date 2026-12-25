# Phase 8 — Testing & Security Report

**Date:** 2026-12-25

**Scope:** Security audit, backend/frontend test expansion, small code-quality
cleanups, regression verification, and documentation updates for Phase 8.
Phases 1–7 behavior and contracts were preserved. No deployment, Firebase rules
or index deployment, data migration, auth/data mode change, or manual
git commit/push was performed. Phase 9 was not started.

## 1. Final Verification Summary

| Check | Working directory | Result |
| --- | --- | --- |
| `python -m compileall -q app tests` | `backend/` (`.venv`) | Passed |
| `python -m pytest -q` | `backend/` (`.venv`) | **313 passed, 1 warning** |
| `python -m pip check` | `backend/` (`.venv`) | No broken requirements found |
| `npm run typecheck` | `frontend/` | Clean |
| `npm test -- --run` | `frontend/` | **19 files, 119 tests passed** |
| `npm run build` | `frontend/` | Passed |
| `npm audit --json` | `frontend/` | **0 vulnerabilities** (311 total deps: 137 prod, 175 dev, 67 optional, 10 peer, 0 peerOptional) |

Baseline before Phase 8 changes was **295 backend tests** and **117 frontend
tests**. Phase 8 added **18 backend tests** and **2 frontend tests**, with no
existing test skipped or weakened.

The single remaining backend warning is the pre-existing
`starlette/testclient.py:37` deprecation for `anyio.abc.BlockingPortal`; it is
not a test failure.

## 2. Security Audit Findings

No confirmed exploitable authentication bypass, privilege-escalation path,
owner-isolation break, secret exposure, or unsafe AI behavior was found in the
reviewed application code. Existing controls were verified by reading the code
and by the existing and newly added tests.

### Authentication, authorization, and ownership

- Passwords use Argon2id; plaintext is never stored or returned.
- JWT verification requires a valid signature, expiry, token type, and subject;
  role claims are not trusted for authorization because the user record is
  re-read from the database. Admin routes additionally reject inactive users
  and demo accounts, even if a demo account's stored role is tampered with.
- Non-bearer and malformed authorization headers return `401` with the safe
  error envelope.
- Admin self-demotion/deactivation and demo-account promotion are blocked.
- Owner-scoped resources return `404` for cross-owner reads and writes rather
  than revealing whether an ID exists. New tests cover appliances, maintenance
  tasks, and warranties, including attempts to link records to another user's
  appliance.
- Conversation message role injection remains blocked at schema, service, and
  exchange-pipeline levels.

### Input validation, errors, headers, and logging

- Pydantic schemas bound fields and reject unknown fields on sensitive payloads.
- Malformed JSON, malformed query parameters, and unknown methods return the
  shared `{ "error": { "code", "message" } }` envelope without echoing raw input
  or internals.
- Security headers and `X-Request-ID` are present on error responses as well as
  successful responses.
- Unexpected repository/database failures return a safe `500 INTERNAL_ERROR`;
  connection strings, exception messages, and tracebacks are not exposed.
- Search terms are escaped before MongoDB regex use; `.*`, `[`, and `(` behave as
  literal text instead of wildcards or regex errors.
- Logging uses a fixed safe-field whitelist and omits tracebacks and request
  bodies.
- Rate limiting remains per-process, as documented in `docs/KNOWN_ISSUES.md`.

### AI safety and provider handling

- Symptom text is bounded, fenced, and labelled as untrusted data in the prompt.
- Deterministic hazard screening runs before/independently of the provider;
  hazardous input overrides unsafe or low-urgency AI advice with emergency
  guidance and professional-help recommendations.
- Risky repair instructions are detected and rejected; schema validation rejects
  malformed AI output; provider timeouts/errors produce `503 AI_UNAVAILABLE` (or
  deterministic safety-only guidance for hazardous symptoms) without fabricating
  a diagnosis.
- New frontend coverage confirms deterministic safety-only messages are clearly
  labelled and display hazard warnings and screening flags.

### Secrets, configuration, and local Firebase/Firestore files

- Tracked files contain only `.env.example` templates; no `.env`, private key,
  or service-account files are tracked. `.env` and key patterns are ignored.
- `.env.example` files contain placeholders only; no real-looking API keys or
  private key blocks were found. `AUTH_MODE` / `DATA_BACKEND` /
  `VITE_AUTH_MODE` defaults were left unchanged.
- Production configuration guards reject invalid auth/data modes, weak or
  placeholder JWT secrets, wildcard CORS, missing Firebase settings for
  Firebase/Firestore modes, and emulator hosts in production.
- Frontend production bundle secret scan found no matches for JWT secret names,
  MongoDB URIs, AI keys, `sk-...` tokens, Google key patterns, private-key
  headers, or credential variable names.
- `firestore.rules` denies every direct client read/write (`allow read, write:
  if false`); `firebase.json` points to `firestore.rules` and
  `firestore.indexes.json`, and index/config tests pass locally. Nothing was
  deployed and no emulator rules-unit test was run.

### Frontend security review

- API access uses the typed client with in-memory legacy token storage; Firebase
  session persistence is the documented auth-mode behavior, not a legacy token
  leak.
- No `dangerouslySetInnerHTML`, direct `innerHTML`, `eval`, cookie access, or
  unsafe `window.open` usage was found in app source; the only page reload is
  the error boundary recovery action.
- Protected and admin routes are guarded in the UI, while backend routes remain
  the authoritative enforcement point.

## 3. Fixes Made

Only small, genuine code-quality cleanups were made; no product behavior or API
contract changed.

- Removed the unused `_unused(value: datetime)` helper and now-unused
  `datetime` import from `backend/app/repositories/conversations.py`.
- Removed unused imports:
  - `datetime` from `backend/app/repositories/appliances.py`
  - `Iterable` from `backend/app/repositories/firestore_repositories.py`
  - `Any` from `backend/app/repositories/stats.py`
  - unused repository imports from `backend/app/services/dashboard_service.py`

No fixes were needed for dual-mode password sync (`identity["_id"]` is the
Firebase UID in both identity repositories), stateless logout, or message role
injection.

## 4. Tests Added

### Backend: `backend/tests/test_phase8_security.py` (18 tests)

- Error responses retain security headers and matching request ID.
- Malformed JSON is rejected without echoing raw input.
- Unknown methods return the safe envelope.
- Malformed pagination/query values return validation errors.
- Database/repository failure returns safe `500` without leaking details.
- Non-bearer and malformed bearer tokens are rejected.
- Forged admin JWT role claim cannot access admin routes.
- Disabled admin tokens are rejected.
- Demo accounts cannot be promoted by an admin.
- Demo accounts with a tampered stored admin role still cannot access admin.
- Cross-owner reads/writes are hidden as not-found across appliances,
  maintenance, and warranties, leaving owner data unchanged.
- Other users cannot link maintenance/warranties to a foreign appliance.
- Search regex metacharacters are treated literally.
- Invalid `DATA_BACKEND` is rejected.
- Production Firestore mode requires project/credentials and rejects emulators.
- `firestore.rules` contains only deny-all `allow` statements.
- `firebase.json` rules/index paths exist and match expected files.
- `.env.example` templates contain no real-looking secrets and keep the legacy
  frontend auth default.

### Frontend (2 tests)

- `frontend/src/pages/__tests__/diagnoses.test.tsx`: appliance-loading failure
  shows a warning and recovers after **Try again** (second request succeeds).
- `frontend/src/pages/__tests__/conversations.test.tsx`: deterministic
  safety-only assistant guidance is labelled correctly and shows the safety
  notice, warning text, and screening flag.

Existing coverage reviewed and retained includes auth flows, protected/admin
routes, ownership isolation, forms and confirmation dialogs, loading/empty/error
states and retries, pagination/search/filter URL persistence, dashboard,
notifications, maintenance, warranties, technicians, conversations, AI
diagnosis flows, API client behavior, accessibility primitives, and Firestore
repository/config parity.

## 5. Commands Executed

From `backend/` with `.venv\Scripts\python.exe`:

```powershell
.venv\Scripts\python.exe -m compileall -q app tests
.venv\Scripts\python.exe -m pytest -q
.venv\Scripts\python.exe -m pip check
```

From `frontend/`:

```powershell
npm run typecheck
npm test -- --run
npm run build
npm audit --json
```

Targeted runs during development:

```powershell
# backend/
.venv\Scripts\python.exe -m pytest -q tests/test_phase8_security.py tests/test_conversations.py tests/test_appliances.py tests/test_admin.py

# frontend/
npx vitest run src/pages/__tests__/diagnoses.test.tsx src/pages/__tests__/conversations.test.tsx
```

## 6. Exact Changed Files

- `backend/app/repositories/appliances.py` — removed unused `datetime` import.
- `backend/app/repositories/conversations.py` — removed unused `datetime`
  import and `_unused` helper.
- `backend/app/repositories/firestore_repositories.py` — removed unused
  `Iterable` import.
- `backend/app/repositories/stats.py` — removed unused `Any` import.
- `backend/app/services/dashboard_service.py` — removed unused repository
  imports.
- `backend/tests/test_phase8_security.py` — new backend security/regression
  suite (18 tests).
- `frontend/src/pages/__tests__/conversations.test.tsx` — added safety-only
  guidance test.
- `frontend/src/pages/__tests__/diagnoses.test.tsx` — added appliance-load
  retry test and a test-helper option for transient appliance failures.
- `Readme.md` — updated project status and counts; linked this report.
- `docs/KNOWN_ISSUES.md` — refreshed date, rules-test note, deployment wording,
  and build-size label; fixed the document title character.
- `docs/phase8-testing-security-report.md` — this report.

`docs/api-contract.md` was not changed because no API behavior or contract
changed. `AUTH_MODE`, `DATA_BACKEND`, and `VITE_AUTH_MODE` defaults were not
changed. Code/test changes from this session were captured by harness
checkpoint commits (`2eaabcf`, `fb1e21e`); no manual `git commit` or `git push`
was run, and documentation changes were left in the working tree.

## 7. Remaining Limitations

- No Python CVE scanner (`pip-audit` is not installed in the backend `.venv`);
  `pip check` verifies dependency consistency only. No new tooling was installed
  to avoid changing the environment.
- No live Firebase Authentication, Firestore, or emulator verification was run;
  Firebase/Firestore behavior is exercised with in-memory fakes. Firestore rules
  are statically verified as deny-all but not executed by the emulator.
- No browser end-to-end suite (Playwright/Cypress), real-device viewport matrix,
  screen-reader/axe run, load test, or penetration test was added.
- Rate limiting remains per process; multi-instance deployments need shared
  storage or proxy-level limits.
- No code-coverage percentage was measured; coverage is assessed by the reviewed
  test inventory and targeted additions.
- Existing documented product/architecture limitations in
  `docs/KNOWN_ISSUES.md` remain unchanged (no background reminder scheduler,
  metadata-only warranty documents, backend-specific search behavior, no live
  production migration/deployment).
- No production data was used, no data migration was run, and no deployment
  occurred.
