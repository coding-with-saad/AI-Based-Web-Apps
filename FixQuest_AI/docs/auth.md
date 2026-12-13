# FixQuest AI — Authentication & Account Security

> Status: Phase 06 implementation notes. Applies to `/api/v1/auth/*`
> (also reachable under `/api/auth/*` alias until versioning is finalized).

## 1. Password storage

- Hashing algorithm: **Argon2id** (`argon2-cffi` `PasswordHasher`, default
  Argon2id `Type.ID`), with per-hash random salts.
- Only the hash is stored in `users.password_hash`. Plaintext is never stored,
  logged, or returned.
- `verify_password` treats malformed/invalid hashes as a failed match instead of
  crashing.
- API responses never include `password_hash` (responses are built from an
  explicit public model).

## 2. Registration

- Email is validated (`EmailStr`) then normalized: trimmed + lowercased.
- Password rules: 8–128 chars, at least one letter and one digit.
- `role`, `is_active`, and other server-owned fields are **not accepted** from
  clients (`extra="forbid"`); registration always creates `role="user"`.
- Duplicate email race safety: friendly pre-check **plus** the unique email index
  and `DuplicateKeyError` → `409 CONFLICT`.

## 3. JWT access tokens

| Setting | Value |
| --- | --- |
| Algorithm | `JWT_ALGORITHM` (default `HS256`) |
| Secret | `SECRET_KEY` (server-side only) |
| Lifetime | `ACCESS_TOKEN_EXPIRE_MINUTES` (default 60) |
| Claims | `sub` (user id), `role`, `type="access"`, `iat`, `exp` |

- Decoding requires `exp`, `iat`, `sub`, `type`, rejects expired/invalid tokens
  and non-access types.
- The `role` claim is **advisory only**. `get_current_user` reloads the user from
  MongoDB; `require_admin` checks the **DB role**, so a forged/stale token claim
  cannot escalate privileges.
- Disabled (`is_active=false`) or deleted users are rejected even with a
  cryptographically valid token.
- Missing/invalid/expired tokens and ownership failures return `401`/`403` with
  generic messages.

## 4. Token transport — trade-offs (decision)

**Do not default to long-lived tokens in `localStorage`.** `localStorage` is
readable by any script on the origin, so a single XSS bug exposes a long-lived
credential.

Chosen MVP approach:
- Keep the **access token in memory** in the SPA (and optionally `sessionStorage`
  for a same-tab reload), never in a URL or HTML.
- Access tokens are short-lived (default 60 minutes); the client re-authenticates
  when expired.
- No refresh token in the MVP.

Future (requires approval):
- Short-lived access token in memory + **HttpOnly, Secure, SameSite** refresh
  cookie with rotation and revocation.
- CSRF protection only if cookie auth is introduced.

Trade-off summary:

| Storage | XSS risk | Persistence | Verdict |
| --- | --- | --- | --- |
| In-memory | Low | Lost on reload | ✅ MVP default |
| `sessionStorage` | Medium | Tab lifetime | ⚠️ Optional convenience |
| `localStorage` (long-lived) | High | Forever | ❌ Avoid |
| HttpOnly cookie | Low (JS can't read) | Configurable | ✅ Future with CSRF plan |

`Authorization: Bearer <token>` is used so cookies/CSRF are not required in the
MVP; CORS stays origin-restricted with `allow_credentials=false`.

## 5. Profile updates

`PATCH /api/v1/auth/me` accepts only:
- `full_name`
- `current_password` + `new_password` (current password is verified before the
  change)

`role`, `email`, `is_active`, `password_hash`, and other fields are rejected with
`422` (`extra="forbid"`). At least one change is required.

## 6. Rate limiting (auth)

The application currently **does not** implement a distributed rate limiter.
Dependencies + `RateLimitError`/`429` handling already exist, but auth brute-force
protection is expected at the **deployment layer**:

- Render / reverse proxy / WAF rules limiting `POST /auth/login` and
  `POST /auth/register` per IP and per account.
- Short fixed windows (e.g. 10 attempts/minute/IP) with `429` + `Retry-After`.
- Generic `401` responses avoid account enumeration.
- Future app-level limiter (Redis-backed, multi-worker safe) can raise
  `RateLimitError` at the service boundary without changing the API contract.

## 7. Error behavior

| Situation | Status | Code |
| --- | --- | --- |
| Duplicate email | 409 | `CONFLICT` |
| Bad credentials / unknown email / inactive | 401 | `UNAUTHORIZED` |
| Missing/invalid/expired token | 401 | `UNAUTHORIZED` |
| Non-admin on admin route | 403 | `FORBIDDEN` |
| Invalid registration payload / role injection | 422 | `VALIDATION_ERROR` |
| Wrong current password | 400 | `VALIDATION_ERROR` |
