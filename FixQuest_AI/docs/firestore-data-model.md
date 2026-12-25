# Firestore Data Model (Phase 2)

This document describes the native Cloud Firestore layout used when
`DATA_BACKEND=firestore`. MongoDB remains the default (`DATA_BACKEND=mongodb`)
during the phased cutover, so both backends can be exercised from the same
FastAPI service layer without changing API contracts.

## Principles

- FastAPI is the only data gateway. The React app never reads or writes
  Firestore directly, and `firestore.rules` denies every client read/write.
- The Firebase Admin SDK bypasses Security Rules, so **authorization is enforced
  in the backend** (`require_admin`, `get_current_user`, owner-scoped
  repository paths). A client-supplied UID is never trusted.
- Owner-scoped data lives in per-user subcollections, so a repository cannot
  accidentally read another user's documents by omitting a filter.
- Document ids are the existing 24-hex MongoDB `_id` values (or Firebase UIDs for
  identities), which keeps API responses and cross-record references stable.
- Existing API response shapes, `404` cross-owner behavior, soft deletes
  (`status=retired`, `deleted_at`), snapshots, and timestamps are unchanged.

## Layout

| Legacy collection | Firestore path | Notes |
| --- | --- | --- |
| `users` | `users/{user_id}` | Top-level. `email` uniqueness via `unique_keys`. |
| `auth_identities` | `auth_identities/{firebase_uid}` | Document id is the Firebase UID. `user_id` is a string in storage. |
| `appliances` | `users/{owner_id}/appliances/{appliance_id}` | Owner-scoped. Soft delete = `status: "retired"`. |
| `diagnoses` | `users/{owner_id}/diagnoses/{diagnosis_id}` | Owner-scoped; references `appliance_id` string. |
| `maintenance_tasks` | `users/{owner_id}/maintenance_tasks/{task_id}` | Owner-scoped; soft delete = `deleted_at`. |
| `warranties` | `users/{owner_id}/warranties/{warranty_id}` | Owner-scoped; soft delete = `deleted_at`. |
| `conversations` | `users/{owner_id}/conversations/{conversation_id}` | Retention-capped (see below). Optional `appliance_id` + `appliance_snapshot`. |
| — | `users/{owner_id}/conversations/{conversation_id}/messages/{message_id}` | Message body, role, optional `diagnosis_id`, validated `ai_response`/`urgency`/`safety_flags`/`ai_generated`, `created_at`. |
| `notifications` | `users/{owner_id}/notifications/{notification_id}` | Owner-scoped, in-app reminders. Generated lazily (once per owner per UTC day); dedup via `unique_keys`. |
| — | `reminder_generation_claims/{owner_id}:{YYYY-MM-DD}` | Top-level deterministic daily claim document; deleted if generation raises. |
| `technicians` | `technicians/{technician_id}` | Shared directory. `seed_key` uniqueness via `unique_keys`. |
| `feedback` | `feedback/{feedback_id}` | One per `(owner_id, diagnosis_id)` via `unique_keys`. |
| `audit_logs` | `audit_logs/{log_id}` | Append-only from the API's perspective. |
| — | `unique_keys/{hashed_key}` | Firestore has no unique indexes; this emulates them transactionally. |

All ids in references (`owner_id`, `appliance_id`, `diagnosis_id`, ...) are
stored as strings. `from_storage()` restores 24-hex ids to `ObjectId` so the
existing serializers and services keep working unchanged.

## Uniqueness without unique indexes

Firestore has no unique constraints, so writes that need one run in a
transaction that checks a deterministic key document first:

- `users_email:<sha256(email)>` → user id
- `feedback:<sha256(owner_id|diagnosis_id)>` → feedback id
- `technician_seed:<sha256(seed_key)>` → technician id
- `notifications_dedup:<sha256(owner_id|dedup_key)>` → notification id

Transactional read-then-write prevents duplicates under concurrency. The
migration script seeds the same keys for existing records.

## Search tokens (Phase 7)

Firestore has no native substring search. Searchable owner-scoped documents
(appliances, diagnoses, maintenance tasks, warranties, conversations,
notifications) and `feedback` store a bounded, sorted, unique array of
lowercase whole-word tokens in `search_tokens` on creation and on relevant
updates (for example a feedback review note is indexed when reviewed). Queries
use equality `array_contains` filters combined with owner paths and other
filters, so no query loads all owner records into Python.

Semantics and limits:

- Matching is whole-word, case-insensitive. A query with multiple words
  requires all tokens (`array_contains` per token). A query containing only
  punctuation matches nothing.
- Tokens longer than 40 characters are truncated; at most 8 query tokens are
  used. Prefix/substring searches that work on MongoDB (escaped regex) may not
  match on Firestore.
- Documents written before Phase 7, or by external tooling, do not have
  `search_tokens` and are not returned by Firestore `search`. A backfill or
  migration rewrite is required to make legacy records searchable.
- Filters (`status`, `urgency`, `unread`, `type`, derived warranty status,
  `review_status`, maintenance `status`) still use normal stored fields.
  Derived warranty status is pushed down as `starts_on`/`expires_on` range
  filters, so it stays bounded and matches the MongoDB status derivation.

## Conversation retention (10 per account)

- `POST /api/v1/conversations` counts the owner's conversations, deletes exactly
  the oldest record(s) needed to make room, and creates the new record inside a
  single Firestore transaction.
- The count/delete/create sequence cannot interleave with another request, so
  concurrent creations cannot exceed the cap.
- Only the owner's subcollection is touched; demo accounts use the same
  repository and are capped identically.
- `GET /api/v1/conversations` returns `retention_limit` and
  `retention_notice` for the UI.
- `POST /api/v1/conversations` accepts optional `title`, `category`, and
  `appliance_id`; a supplied appliance must exist in the owner's subcollection
  (`404` otherwise), and its snapshot/context is stored with the conversation.
  Messages are written to the messages subcollection. An exchange writes the
  user and assistant messages in one transaction; if it fails, the newly
  created diagnosis is deleted as compensation.
- Public message creation accepts only `role="user"`; assistant messages are
  written only by the validated AI exchange and must carry `ai_generated=true`
  and a validated `ai_response` to be treated as trusted context.
- Diagnoses, appliances, maintenance, warranties, feedback, technicians, and
  audit logs are never subject to this cap.

The MongoDB bridge (`app/repositories/conversations.py`) enforces the same cap
with a per-owner lock so behavior is consistent while `DATA_BACKEND=mongodb`.

## Required Firestore indexes

`firestore.indexes.json` contains every composite index used by the
repositories. Deploy with:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

Single-field indexes are automatic. Composite indexes are required for
equality-filter + sort combinations (for example `status == "active"` ordered by
`created_at DESC`) and for multi-field orderings such as
`due_date ASC, created_at ASC`. If an index is missing, Firestore returns
`FAILED_PRECONDITION` with a console link; create the listed index before
cutover.

The index file lives at the repository root (`firestore.indexes.json`) so the
Firebase CLI finds it. Do not delete an index that is still used by a query.

Phase 6 removed the rejected single-field `appliances` collection-group index
(`queryScope: COLLECTION_GROUP`, field `status`). Notification reads use only
the owner subcollection path with single-field filters/orderings (`is_read`,
`dedup_key`, `created_at`), which Firestore indexes automatically; therefore no
notification composite index is declared. Index/rules deployment was not
performed as part of Phase 6.

## Configuration

```env
DATA_BACKEND=firestore          # mongodb (default) | firestore
FIREBASE_PROJECT_ID=...
FIREBASE_CREDENTIALS_JSON=...   # or FIREBASE_CREDENTIALS_PATH / ADC
FIRESTORE_DATABASE=(default)
FIRESTORE_EMULATOR_HOST=         # development only; refused in production
FIRESTORE_CONVERSATION_LIMIT=10
```

Production validation refuses `DATA_BACKEND=firestore` without
`FIREBASE_PROJECT_ID` and credentials, and refuses the Firestore emulator.

## Migration tool

`backend/scripts/migrate_to_firestore.py` copies MongoDB records into this
layout. It is non-destructive and idempotent:

```bash
# Dry run (default): reads both sides, writes nothing
python scripts/migrate_to_firestore.py

# Apply
python scripts/migrate_to_firestore.py --apply --report migration-report.json

# Replace conflicting destination documents (only after review)
python scripts/migrate_to_firestore.py --apply --overwrite
```

Behavior:

- Deterministic ids mean a second run reports the same records as `unchanged`.
- Conflicting destination documents are skipped unless `--overwrite` is given.
- Nothing is deleted from MongoDB or Firestore.
- The report lists per-collection `source`, `written`, `unchanged`, `conflicts`,
  `skipped`, `errors`, plus source/Firestore counts and missing-document checks.
- The tool refuses to run without `MONGODB_URI` and Firebase credentials, and it
  never logs secrets.

## Testing without a real project

- `backend/tests/fakes/firestore.py` implements the `DocumentBackend` protocol
  in memory, serializing transaction callbacks the way Firestore serializes
  read/write sets.
- Repository parity, ownership isolation, retention/concurrency, and migration
  tests run against that fake, so CI needs no Firebase credentials.
- The MongoDB suite still runs against `mongomock` because the default backend
  remains MongoDB.

## Open items before cutover

- Create the Firebase project, enable Email/Password, create a least-privilege
  service account, and decide Spark vs Blaze for backups/exports.
- Run the migration against a staging copy, then verify record counts and a
  sample of each collection.
- Optionally run an emulator smoke test (`firestore.emulator` + Auth emulator)
  before switching `DATA_BACKEND`.
