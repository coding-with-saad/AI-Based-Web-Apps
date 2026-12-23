# FixQuest AI — Phase 22 Security, Accessibility, Responsive & Performance Audit

> Scope: repository as of Phase 22. This is an internal, best-effort audit of the
> application code and local build. It is **not** a formal penetration test,
> security certification, or accessibility conformance certification. Items not
> actually executed are listed under "Manual checks not performed".

## 1. Method

- Reviewed backend configuration, auth/security, database access, repositories,
  services, schemas, routes, middleware, error handling, logging, AI provider and
  safety screening.
- Reviewed the frontend API client, auth context, route guards, layout, dialogs,
  form primitives, navigation, and representative pages.
- Ran the backend and frontend test suites, TypeScript typecheck, production
  build, dependency checks, a build-output secret scan, and computed WCAG 2.x
  contrast ratios for the theme palette.
- Fixed issues that were concrete and in scope; no broad rewrites or new
  dependencies were introduced.

## 2. Secrets and client build

| Check | Result |
| --- | --- |
| `.env` files in the repository | None found; only `backend/.env.example` and `frontend/.env.example` |
| `.env.example` contents | Placeholders only |
| `.gitignore` coverage | Ignores `.env`, `.env.*` (except examples), `node_modules/`, `dist/`, `.venv/` |
| Frontend bundle secret scan (`dist/`) | No matches for JWT secret names, Mongo URIs, AI keys, `sk-…`, Google key patterns, private-key headers, or password hashes |
| Client-only configuration | `VITE_API_BASE_URL` only; JWT access token is held in memory (`tokenStore`), never `localStorage`/`sessionStorage` |
| Secrets in logs | JSON formatter emits a fixed field whitelist and omits stack traces; no request bodies/query strings logged |

Artifacts: production JS ≈ 471.7 KB (≈131.5 KB gzip), CSS ≈36.2 KB (≈7.2 KB gzip).

## 3. Authentication and session

Verified by code review and existing tests:

- Passwords hashed with Argon2id; plaintext never stored/returned/logged.
- JWT requires `exp`, `iat`, `sub`, `type="access"`; wrong type/expired/invalid
  tokens are rejected.
- Role is re-read from MongoDB on protected routes; a forged/stale token claim
  cannot escalate privileges. Inactive/deleted users are rejected.
- `401` for missing/invalid credentials, `403` for authenticated-but-forbidden,
  cross-user ownership failures return `404`.
- Token is short-lived (default 60 min) and stored in memory only.

**Fixed:** a production deployment could previously start with the weak default
`SECRET_KEY` (`dev-only-change-me`) or a wildcard CORS origin. Added a fail-fast
production guard (`assert_secure_production_settings`) that refuses placeholder
or short secrets (<32 chars) and wildcard origins when `ENVIRONMENT` is
`production`/`prod`. Development/test defaults remain allowed. Covered by new
tests in `backend/tests/test_runtime_security.py`.

**Known limitation:** application-level distributed rate limiting is still not
implemented. Auth brute-force protection is expected at the deployment/proxy
layer (documented in `docs/auth.md`). A per-process limiter would be inconsistent
across workers, so it was not added without a shared store.

## 4. Authorization and ownership

- User-owned repositories (`appliances`, `maintenance`, `warranties`,
  `diagnoses`, `feedback`) scope reads/updates/deletes by `owner_id`.
- Admin routes re-check the DB role via `require_admin`; self-demotion and
  last-active-admin removal are blocked.
- Cross-user access returns `404` rather than revealing existence.
- Regression tests from Phase 21 cover cross-user edit/complete/relink attempts.

## 5. Input validation, injection, and uploads

- Pydantic models use bounds and `extra="forbid"` for auth, profile, appliance,
  maintenance, warranty, diagnosis, feedback, technician, and admin payloads.
- Path/query ObjectIds are validated before use; invalid IDs map to `404`/`422`
  without leaking existence.
- Search uses `re.escape`, so user text is not treated as a regex.
- No use of `eval`, `exec`, `innerHTML`, or `dangerouslySetInnerHTML` in app code.
- No file-upload endpoint exists. Warranty documents are metadata-only
  (`document_upload_available` is always `false`); arbitrary/base64 file fields
  are rejected by `extra="forbid"`.

## 6. AI integration and prompt injection

- AI key, model, and base URL are server-side settings only.
- Symptom text is length-bounded, trimmed, fenced in the prompt, and explicitly
  labelled as untrusted data; the system prompt forbids instruction-following
  from that text.
- Provider calls use a timeout and bounded retries; malformed output is rejected
  by strict schema validation; failure returns `503 AI_UNAVAILABLE` rather than a
  fabricated diagnosis.
- Deterministic safety screening runs independently and overrides unsafe advice;
  blocked-advice patterns prevent hazardous repair instructions.
- Hazardous input with an unavailable provider returns deterministic safety-only
  guidance, clearly labelled as not an AI diagnosis.

## 7. Errors, logging, dependencies

- Central exception handlers return a single safe error envelope; internal
  exception details/stack traces are not exposed to clients.
- Structured logs use a whitelist of safe fields.
- `npm audit --omit=dev`: **0 vulnerabilities** (11 production dependencies).
- `pip check`: **no broken requirements**.
- Python dependency vulnerability scanning (`pip-audit`) is not installed and
  was not run; this is a documented gap.

## 8. Accessibility fixes and checks

Verified/implemented:

- Global `:focus-visible` ring; removed `focus:outline-none` from form controls so
  keyboard focus is visible again.
- Skip-to-main-content links on both the protected shell and the public shell.
- Native modal `<dialog>` with `aria-labelledby`/`aria-describedby`, Escape and
  backdrop close; mobile navigation traps focus and now restores focus to the
  opener on close.
- Account menu: `aria-haspopup`/`aria-expanded`, Escape returns focus to the
  trigger, and Arrow Up/Down/Home/End move between menu items.
- Admin tabs: `aria-selected`, roving `tabIndex`, Arrow/Home/End keyboard
  navigation, and `aria-controls`/`aria-labelledby` wiring to the tab panel.
- `FormField` now automatically associates hint/error text with the control via
  `aria-describedby` (caller-supplied associations are preserved), and errors use
  `role="alert"`.
- Loading buttons expose `aria-busy`; toasts use `aria-live`, with errors as
  `role="alert"`.
- `prefers-reduced-motion` disables animations/transitions.
- Icons are decorative (`aria-hidden`) and icon-only controls have labels.

Contrast (WCAG 2.x, normal-text target 4.5:1) computed from the theme palette:

| Pair | Ratio |
| --- | --- |
| ink / canvas | 15.69:1 |
| ink-soft / canvas | 9.88:1 |
| muted / canvas | 4.65:1 |
| muted / surface | 4.96:1 |
| white / brand | 5.47:1 |
| brand / brand-soft | 4.75:1 |
| danger / danger-soft | 5.75:1 |
| success / success-soft | 4.78:1 |
| info / info-soft | 5.42:1 |
| warning / warning-soft (after fix) | 5.97:1 |

**Fixed:** the warning token was previously `#a5610b` (4.43:1 on the warning
surface, below AA for small text). Darkened to `#8a4f08` (5.97:1).

## 9. Responsive layout and performance

- Layouts use mobile-first grids/flex with `min-w-0`, wrapping controls, and
  bounded dialog widths (`min(100%-2rem, 32rem)`); no data tables were found.
- Pagination is button-based with distinct `aria-label`s and disabled states.
- Assets are SVG icons and one SVG favicon; no large raster images or external
  font downloads were introduced, so layout-shift risk from images is low.
- Build succeeded; no bundle-size budget is configured, so no performance budget
  is claimed.

## 10. Checks run (actual results)

| Command | Result |
| --- | --- |
| `backend: .\.venv\Scripts\python.exe -m pytest -q` | **203 passed, 1 warning** |
| `backend: .\.venv\Scripts\python.exe -m compileall -q app tests` | exit 0 |
| `frontend: npm run test -- --run` | **15 files, 80 tests passed** |
| `frontend: npm run typecheck` | passed |
| `frontend: npm run build` | passed (2273 modules) |
| `frontend: npm audit --omit=dev` | 0 vulnerabilities |
| `backend: python -m pip check` | no broken requirements |
| Build-output secret scan | no secret patterns found |

## 11. Manual checks not performed

- No formal penetration test, DAST/SAST tool, or security certification.
- No `axe-core`/automated accessibility conformance run and no manual
  screen-reader (NVDA/VoiceOver) testing.
- No real-device or browser-matrix responsive testing at specific viewports;
  responsiveness was reviewed from layout code only.
- No Lighthouse/WebPageTest performance measurement, CLS/LCP field data, or load
  testing.
- No rate-limit load test; the limiter is still a deployment concern.
- No `pip-audit`/OSV scan for Python packages.
- No production deployment or live MongoDB/Atlas verification in this phase.

## 12. Conclusion

No shipped secrets were found, the identified critical configuration risk
(weak production JWT secret / wildcard CORS) is now blocked at startup, and the
key navigation, dialog, tab, and form interactions were made keyboard-accessible
and contrast-safe. Remaining items are documented above and are not claimed as
certified or fully tested.

## 13. Phase 4 addendum (security, performance, production readiness)

This addendum supersedes the rate-limiting limitation noted in section 3.

### Fixed / added

| Item | Change |
| --- | --- |
| Missing abuse protection | Added `RateLimitMiddleware` (sliding window, per client + rule). Auth endpoints: 10/min. AI creation/exchange: 30/min. General API: 120/min. Returns `429 RATE_LIMITED` with `Retry-After`. Configurable via `RATE_LIMIT_*`; `TRUST_PROXY_HEADERS=false` by default so `X-Forwarded-For` cannot be spoofed. |
| Missing security headers | Added `SecurityHeadersMiddleware`: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP, `frame-ancestors 'none'` CSP, `Cache-Control: no-store`, and HSTS only for HTTPS production traffic. |
| Firestore read cost | `GoogleFirestoreBackend.count` now uses count aggregation instead of streaming every document. Lists for users, appliances, diagnoses, technicians, audit logs, and conversations push `offset`/`limit` into Firestore when no Python-side search is required. |
| Frontend bundle | Route-level `React.lazy` code splitting. Main bundle fell from 610.5 KB (171.5 KB gzip) to 422.2 KB (130.8 KB gzip); the >500 KB advisory is gone. |
| Unsafe response parsing | The API client now rejects a successful non-JSON response as `INVALID_RESPONSE` instead of returning text cast as data. |
| Firestore ordering inconsistency | Conversation listing now orders newest first on both backends. |

### Firebase / Firestore status

- `firestore.rules` denies every direct client read/write; FastAPI remains the
  only data gateway and the Admin SDK bypasses rules.
- Service-account credentials are backend-only (`.env`/secret manager); the
  frontend receives only public `VITE_FIREBASE_*` identifiers.
- Composite indexes are declared in `firestore.indexes.json`.
- Rules were **not** executed against the Firestore emulator in this phase.

### Verified (actual results)

| Command | Result |
| --- | --- |
| `backend: pytest -q` | **254 passed**, 1 warning |
| `backend: python -m compileall -q app tests scripts` | OK |
| `frontend: npm run typecheck` | passed |
| `frontend: npx vitest run --maxWorkers=1` | **97 passed**, 18 files |
| `frontend: npm run build` | passed; no chunk-size warning |
| `frontend: npm audit --omit=dev` | 0 vulnerabilities |
| `backend: pip check` | no broken requirements |
| `backend: pip-audit` | not installed; not run |

### Remaining risks

- The rate limiter is per process. Multiple Render instances need a shared
  store (for example Redis) for a global limit.
- No real Firestore/Auth emulator or live-project smoke test in this
  environment; Firestore paths are covered by the in-memory backend fake.
- No formal penetration test, SAST/DAST, screen-reader test, or real-device
  viewport matrix.
- `pip-audit` is unavailable, so Python dependency vulnerability scanning is
  still a gap.
- Conversation exchange writes are not a single cross-collection transaction.
