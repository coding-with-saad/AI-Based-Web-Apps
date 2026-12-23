# FixQuest AI — System Architecture

> Describes the application as implemented in this repository. Anything that
> requires external credentials or a deployment is marked as such.

## 1. Overview

FixQuest AI is a home-appliance care assistant:

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS (`frontend/`).
- **Backend:** FastAPI + Python 3.13 (`backend/`).
- **Authentication:** Firebase Authentication, verified by the Firebase Admin
  SDK. Legacy Argon2 + JWT remains available in `legacy`/`dual` modes.
- **Database:** Cloud Firestore via the Firebase Admin SDK
  (`DATA_BACKEND=firestore`). MongoDB/PyMongo remains the default rollback path
  until the production cutover.
- **AI:** Server-side OpenAI-compatible provider with strict schema validation
  and deterministic safety screening.
- **Deployment targets:** Vercel (frontend) and Render (backend).

FastAPI is the only data gateway. The browser never reads or writes Firestore
directly; `firestore.rules` denies all client access.

## 2. Component diagram

```
Browser (React SPA)
  ├── Firebase Web SDK ──► Firebase Authentication
  └── fetch + Bearer ID token ──► FastAPI (Render)
                                    ├── get_current_user (Admin SDK verify)
                                    ├── require_admin (DB role + demo check)
                                    ├── services (validation, safety, AI)
                                    ├── repositories
                                    │     ├── Firestore (Admin SDK)
                                    │     └── MongoDB (rollback)
                                    └── AI provider (server-side key)
```

## 3. Authentication and identity

- `AUTH_MODE=legacy|dual|firebase` (default `legacy`).
  - `legacy`: Argon2 password hash + HS256 JWT.
  - `dual`: accepts Firebase ID tokens and legacy JWTs; Firebase owns new
    registrations, while existing accounts can still sign in and get linked.
  - `firebase`: Firebase Authentication only.
- `auth_identities/{firebase_uid}` maps a Firebase UID to the stable legacy
  `users/_id`, so existing records and relationships keep working during the
  migration.
- The frontend uses `browserLocalPersistence` so the Firebase session survives a
  refresh. The API ID token is held in memory (`tokenStore`) and refreshed by
  `onIdTokenChanged`.
- Role and demo status are re-read from the database on every protected request;
  token claims are never trusted for authorization.
- Demo accounts (`is_demo=true`) are rejected by `require_admin` even if their
  stored role is `admin`.

## 4. Data model

Owner-scoped records live in per-user subcollections; shared records are
top-level. Document ids are the existing 24-hex ids (or Firebase UIDs for
identities), which preserves API contracts and cross-record references.

```
users/{user_id}
auth_identities/{firebase_uid}
users/{uid}/appliances/{id}
users/{uid}/diagnoses/{id}
users/{uid}/maintenance_tasks/{id}
users/{uid}/warranties/{id}
users/{uid}/conversations/{id}
users/{uid}/conversations/{id}/messages/{id}
technicians/{id}
feedback/{id}
audit_logs/{id}
unique_keys/{hashed_key}
```

`unique_keys` provides transactional uniqueness for email, feedback per
diagnosis, and technician seed keys because Firestore has no unique indexes.
See `docs/firestore-data-model.md` for details and indexes.

## 5. Request flow

1. The React client obtains a Firebase ID token and sends
   `Authorization: Bearer <token>`.
2. Middleware assigns a request id, applies rate limiting, and adds security
   headers.
3. `get_current_user` verifies the token with the Admin SDK, resolves the
   identity mapping, reloads the user, and rejects missing/inactive users.
4. Routes call services; services enforce ownership, validation, and business
   rules; repositories scope every query to the owner.
5. Errors are rendered through one safe envelope with a request id.

Cross-user access returns `404` (not `403`) so resource existence is not leaked.
Admin endpoints return `403` to non-admins.

## 6. AI troubleshooting flow

1. The user submits symptoms (optionally with an appliance/category).
2. Pydantic bounds and cleans the input.
3. Deterministic safety screening runs first.
4. The provider is called with a timeout and bounded retries.
5. Output is validated against a strict schema and checked for blocked advice.
6. Hazardous input overrides unsafe advice with deterministic safety guidance.
7. On provider failure: `503 AI_UNAVAILABLE` (or safety-only guidance for
   hazardous input). No answer is fabricated.
8. The validated result is persisted as a diagnosis; conversation exchanges
   also store the user and assistant messages.

## 7. Conversation retention

- Maximum 10 conversations per account (`FIRESTORE_CONVERSATION_LIMIT`).
- On the 11th, exactly the oldest is deleted inside one Firestore transaction
  (count → delete oldest → create).
- Listing is newest-first and owner-scoped.
- Demo accounts follow the same rule.
- The MongoDB bridge enforces the same cap with a per-owner lock.

## 8. Security boundaries

- Frontend: no Firestore access, no service-account credentials, only public
  Firebase web identifiers.
- Backend: Admin SDK credentials from environment/secret manager; admin checks
  in `require_admin`; owner scoping in repositories.
- Firestore rules: deny all direct client reads/writes.
- AI keys: backend only.

## 9. Performance

- Firestore count aggregation and pushed-down pagination for large lists.
- Route-level code splitting in the frontend (main bundle 422 KB / 131 KB gzip).
- Bounded pagination (`page_size <= 100`) on list endpoints.

## 10. Deployment topology

- Vercel serves the static Vite build and rewrites SPA routes.
- Render runs `uvicorn app.main:app`.
- Firebase provides Authentication and Firestore.
- The AI provider is called from Render with a server-side key.

No deployment was performed from this repository.
