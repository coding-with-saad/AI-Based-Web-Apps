# Phase 2 Completion Report — Firestore Data Layer + Conversation Retention

Date: 2026-12-14
Project: `D:\Web Project\FixQuest_AI`
Status: **Complete and verified. Phase 3 not started.**

## Scope delivered

1. **Reversible Firestore backend**
   - `DATA_BACKEND=mongodb|firestore` (default `mongodb`) keeps the Phase 1
     bridge and rollback path intact.
   - `app/db/firestore_backend.py`: `DocumentBackend` protocol + Google
     Firestore adapter (filters, ordering, pagination, transactions, collection
     groups). Unsupported Mongo operators raise instead of being emulated.
   - `app/core/firestore.py`: lazy client provider that reuses the Phase 1
     Firebase Admin app/credentials; emulator support for development.
   - `app/core/config.py`: Firestore settings and production validation.

2. **Eight-collection repository migration**
   - `app/repositories/firestore_repositories.py` implements users, auth
     identities, appliances, diagnoses, maintenance tasks, warranties,
     technicians, feedback, and audit logs with the existing public method
     contracts.
   - Owner-scoped records use `users/{uid}/<collection>` subcollections;
     shared records stay top-level.
   - `unique_keys` provides transactional uniqueness for email,
     feedback-per-diagnosis, and technician seed keys.
   - `app/core/deps.py` selects Mongo or Firestore repositories without changing
     routes/services.
   - Admin stats now go through `get_stats_repository()`; no raw PyMongo remains
     in `admin_service.collect_stats`.

3. **Conversation retention (10 per account)**
   - Routes: `POST/GET /api/v1/conversations`,
     `GET/DELETE /api/v1/conversations/{id}`,
     `POST /api/v1/conversations/{id}/messages`.
   - Firestore: count → delete oldest → create inside one transaction; exactly
     one oldest conversation is evicted when an 11th is created.
   - MongoDB bridge uses a per-owner lock for the same cap during rollback.
   - Owner isolation is structural; demo accounts use the same repository and
     cap.
   - API exposes `retention_limit` and `retention_notice`; the diagnosis history
     page displays the notice.

4. **Migration tooling**
   - `backend/scripts/migrate_to_firestore.py` copies all collections, splits
     embedded conversation messages into the `messages` subcollection, preserves
     ids and references, seeds `unique_keys`, and reports per-collection counts,
     conflicts, errors, and missing-document validation.
   - Idempotent: reruns report unchanged documents. Non-destructive: no deletes.
     `--overwrite` is opt-in after review.

5. **Security and operations**
   - `firestore.rules`: deny all direct client reads/writes. FastAPI remains the
     only gateway; Admin SDK bypass is handled by backend authorization.
   - `firestore.indexes.json` + `firebase.json`: composite indexes required by
     repository queries.
   - `docs/firestore-data-model.md`: layout, uniqueness, retention, indexes,
     configuration, migration procedure, open items.
   - `.env.example` updated; migration reports ignored by Git.

## Verification (no production credentials)

| Check | Command | Result |
| --- | --- | --- |
| Backend tests | `python -m pytest -q` | **241 passed** (1 unrelated Starlette warning) |
| Backend compile | `python -m compileall -q app tests scripts` | **OK** |
| Frontend typecheck | `npm run typecheck` | **clean** |
| Frontend tests | `npx vitest run --maxWorkers=1` | **92 passed** (17 files) |
| Frontend build | `npm run build` | **success** (chunk-size advisory only) |

New test coverage:

- `tests/test_firestore_repositories.py` — auth, appliances CRUD/search/
  pagination, diagnoses + feedback, maintenance recurrence, warranties,
  technicians, admin stats on the Firestore backend.
- `tests/test_conversations.py` — retention order/cap, 11th-eviction, owner
  isolation, messages, concurrent creation, demo retention.
- `tests/test_migration.py` — full copy, idempotent rerun, dry run, conflict
  skip/overwrite.

The in-memory `tests/fakes/firestore.py` serializes transaction callbacks like
Firestore serializes read/write sets, so no Firebase project or emulator is
needed in CI.

## Explicitly not done

- No deployment, no real data migration, no production credentials, no emulator
  smoke test.
- No removal of MongoDB, PyMongo, Argon2, or legacy JWT.
- No AI behavior or API response-shape changes.
- No conversation chat UI (Phase 3); API + retention notice are ready.
- Phase 3 not started; no commits made.

## Before Phase 3 / cutover

1. Provision Firebase project + Email/Password + authorized domains.
2. Create a least-privilege service account (secret manager only).
3. Deploy rules/indexes: `firebase deploy --only firestore:rules,firestore:indexes`.
4. Run the migration against staging, review the report, and spot-check each
   collection.
5. Decide Spark vs Blaze for backups/exports/PITR.
