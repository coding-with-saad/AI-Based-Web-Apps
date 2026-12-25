# FixQuest AI — Data Model

> Status: design contract (Phase 02). MongoDB (PyMongo). DB name default
> `fixquest_ai`, configurable via `DATABASE_NAME`.

## 1. Conventions

- **Document id:** Mongo `ObjectId`, serialized to clients as `id` (string).
  `_id` is never returned raw. Invalid ObjectIds are rejected before querying.
- **Timestamps:** stored as timezone-aware UTC datetimes; serialized ISO 8601
  with `Z` (e.g. `2026-01-01T12:00:00Z`).
- **Ownership:** every user-owned collection has `owner_id` (ObjectId → `users._id`).
  Every user-scoped read/update/delete query **must** filter by
  `owner_id = current_user.id`. Ownership mismatch behaves as `404`.
- **Soft-delete:** recipes use archive flags (`status`, `is_active`) instead of
  hard deletes where history matters. No collection is ever dropped.
- **Indexes:** created idempotently at startup (Mongo `create_index` is
  idempotent). Never drop indexes/collections. Duplicate-key errors are caught
  and mapped to `409 CONFLICT`.
- **Validation:** enforced by Pydantic at the API boundary; DB has index-level
  guarantees only (no schema-less trust).
- **Search (`search?`):** server-side and owner-scoped. MongoDB performs an
  escaped case-insensitive substring regex match. Firestore stores lowercase
  whole-word `search_tokens` and queries with `array_contains` (see
  `docs/firestore-data-model.md`), so prefix/substring results can differ and
  legacy Firestore documents without tokens are not matched.
- **Secrets:** password hashes only via Argon2id; never store plaintext secrets.

## 2. Enumerations (shared)

| Enum | Values |
| --- | --- |
| `role` | `user`, `admin` |
| `appliance_category` | `air_conditioner`, `refrigerator`, `washing_machine`, `electronics`, `other` |
| `appliance_status` | `active`, `retired` |
| `urgency` | `low`, `medium`, `high`, `emergency` |
| `likelihood_label` | `low`, `medium`, `high` |
| `maintenance_status` | `pending`, `completed`, `skipped` |
| `recurrence` | `none`, `monthly`, `quarterly`, `semi_annual`, `annual` |
| `warranty_status` | `active`, `expiring_soon`, `expired`, `not_started` (derived, not stored) |
| `verification_status` | `unverified`, `pending`, `verified` (admin-recorded directory state) |
| `feedback_review_status` | `pending`, `approved`, `rejected` |
| `diagnosis_status` | `completed`, `failed` |
| `notification_type` | `maintenance_due`, `overdue_maintenance`, `warranty_expiry` |
| `notification_source_type` | `maintenance_task`, `warranty` |

## 3. Collections

### 3.1 `users`
| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `email` | string | required, trimmed, lowercased, valid email, **unique** |
| `password_hash` | string | required, Argon2id hash; never serialized |
| `full_name` | string | required, 1–120 chars |
| `role` | string | enum `role`, default `user` |
| `is_active` | bool | default `true`; disabled users cannot log in |
| `created_at` | datetime UTC | set on insert |
| `updated_at` | datetime UTC | set on update |

Indexes:
- `{ email: 1 }` unique
- `{ role: 1 }` (admin queries)

Notes: login compares Argon2id hash; response never includes `password_hash`.

### 3.2 `appliances`
| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `owner_id` | ObjectId | required → `users._id` |
| `name` | string | required, 1–120 |
| `category` | string | enum `appliance_category` |
| `brand` | string? | ≤ 80 |
| `model` | string? | ≤ 80 |
| `serial_number` | string? | ≤ 120 |
| `location` | string? | e.g. room, ≤ 80 |
| `purchase_date` | date? | UTC date |
| `notes` | string? | ≤ 2000 |
| `status` | string | enum `appliance_status`, default `active` |
| `created_at` | datetime UTC | set on insert |
| `updated_at` | datetime UTC | set on update |

Indexes:
- `{ owner_id: 1, created_at: -1 }` (list)
- `{ owner_id: 1, category: 1 }` (filter)

Deletion: `DELETE` sets `status: "retired"` (soft delete). Historical diagnoses
are preserved via snapshots (see §5).

### 3.3 `diagnoses`
| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `owner_id` | ObjectId | required → `users._id` |
| `appliance_id` | ObjectId? | → `appliances._id`; null if ad-hoc/category-only |
| `appliance_snapshot` | object? | `{ name, category, brand?, model? }` captured at creation |
| `symptoms` | string | required, trimmed, 1–2000 (full user input, retained) |
| `input_summary` | string | ≤300, derived prefix of `symptoms` for list views |
| `ai_response` | object | validated AI/safety schema (§4); persisted only when available |
| `urgency` | string | enum `urgency` |
| `safety_screened` | bool | true when deterministic screening ran |
| `safety_flags` | string[] | matched hazard keys (e.g. `smoke`, `gas_smell`) |
| `ai_generated` | bool | false for deterministic safety-only responses |
| `provider` | string | provider key used (`safety_rules` for deterministic) |
| `model` | string | model id used (`deterministic` for safety-only) |
| `schema_version` | string | AI output schema version, e.g. `ai-advice-v1` |
| `prompt_version` | string | prompt version, e.g. `prompt-v1` |
| `status` | string | enum `diagnosis_status` |
| `created_at` | datetime UTC | set on insert |

Indexes:
- `{ owner_id: 1, created_at: -1 }` (history)
- `{ owner_id: 1, appliance_id: 1 }` (per-appliance history)
- `{ owner_id: 1, urgency: 1 }` (filter)

Notes: failed provider calls with non-hazardous input are **not persisted**
(the API returns `503 AI_UNAVAILABLE`). Hazardous input with a provider failure
is persisted as a clearly labeled deterministic safety-only record
(`ai_generated=false`). Never fabricate an `ai_response`. Diagnosis records are
immutable history; feedback is stored separately and never mutates them.

### 3.4 `maintenance_tasks`
| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `owner_id` | ObjectId | required |
| `appliance_id` | ObjectId? | → `appliances._id` (owner-scoped; optional) |
| `appliance_snapshot` | object? | same shape as diagnoses |
| `title` | string | required, trimmed, 1–120 |
| `description` | string? | ≤ 2000 |
| `category` | string? | enum `appliance_category`; independent of the linked appliance |
| `due_date` | date | required; **date-only**, stored as UTC midnight |
| `recurrence` | string | enum `recurrence`, default `none` |
| `status` | string | enum `maintenance_status`, default `pending` |
| `completed_at` | datetime UTC? | set when completed; cleared when reopened/skipped |
| `next_task_id` | ObjectId? | internal link to the auto-created next occurrence |
| `deleted_at` | datetime UTC? | soft-delete marker; hidden from owner-facing queries |
| `created_at` | datetime UTC | set on insert |
| `updated_at` | datetime UTC | set on update |

Indexes:
- `{ owner_id: 1, status: 1, due_date: 1 }` (due list)
- `{ owner_id: 1, due_date: 1 }`
- `{ owner_id: 1, appliance_id: 1, due_date: 1 }` (per-appliance history)

Date semantics: `due_date` is a calendar date (no time-of-day). `completed_at`
and all record timestamps are UTC datetimes. `is_overdue` and `is_upcoming`
(pending task due within 7 days) are computed at read time, never stored.
Completing a recurring task via `POST /maintenance/{id}/complete` creates the next
pending occurrence (with the date advanced by calendar month, clamped to month
length) once; spawning is idempotent via a deterministic child id and the stored
`next_task_id` link (a retry recomputes the same id and returns the existing
child). This is scheduling only and does **not** send push/email/SMS
notifications. Editing `status` through `PUT` sets `completed_at` but does not
schedule recurrence. `DELETE` is a soft delete (`deleted_at` set); records are
retained but excluded from list/detail.

`POST /maintenance/{id}/snooze` reschedules a `pending` task only: with
`{ "due_date": "YYYY-MM-DD" }` it sets that date (past dates -> `422`), and with
`{}` it defaults to today + 7 days (UTC). Recurrence, ownership, and audit
semantics are unchanged; completed/skipped tasks return `409`. Curated
category-specific task templates are served from in-code reference data
(`GET /maintenance/templates`) and are not stored until the client creates a
task through the normal validated endpoint.

### 3.5 `warranties`
| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `owner_id` | ObjectId | required |
| `appliance_id` | ObjectId? | → `appliances._id` (owner-scoped; optional) |
| `appliance_snapshot` | object? | `{ name, category, brand?, model? }` captured on link/update |
| `provider_name` | string | required, trimmed, 1–120 |
| `policy_number` | string? | ≤ 120 |
| `coverage_summary` | string? | ≤ 2000 |
| `starts_on` | date | required; **date-only**, stored as UTC midnight |
| `expires_on` | date | required; must be ≥ `starts_on` |
| `document_metadata` | object? | `{ file_name, content_type?, size_bytes? }`; metadata only |
| `deleted_at` | datetime UTC? | soft-delete marker; hidden from owner-facing queries |
| `created_at` | datetime UTC | set on insert |
| `updated_at` | datetime UTC | set on update |

Indexes:
- `{ owner_id: 1 }`
- `{ owner_id: 1, expires_on: 1 }` (expiry lists)
- `{ owner_id: 1, appliance_id: 1, expires_on: 1 }` (per-appliance)

Derived status (never stored, never accepted from the client):
`not_started` when `starts_on > today`; else `expired` when `expires_on < today`;
else `expiring_soon` when `expires_on` is within 30 days; else `active`.
`days_until_expiry` is computed on read. `DELETE` sets `deleted_at` (soft delete).

Document handling is **metadata-only**. No file bytes, URLs, or storage paths are
stored, and there is no upload endpoint until secure object storage is
configured. Responses state `document_upload_available: false`.

### 3.6 `technicians` (informational; admin-managed)
| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `name` | string | required, trimmed, 1–120 |
| `business_name` | string? | ≤ 120 |
| `service_categories` | string[] | required, ≥1, deduped subset of `appliance_category` |
| `service_area` | string | required, trimmed, 1–120 |
| `contact_phone` | string? | ≤ 40, informational only |
| `contact_email` | string? | valid email or null |
| `description` | string? | ≤ 2000 |
| `verification_status` | string | enum `verification_status`, default `unverified`; admin-recorded |
| `verified_at` | datetime UTC? | server-set when status becomes `verified`; cleared otherwise |
| `is_active` | bool | default `true`; public visibility flag |
| `archived_at` | datetime UTC? | set when archived; cleared on republish |
| `is_demo` | bool | server-owned; fictional demo entry flag |
| `seed_key` | string? | internal idempotent demo-seed key |
| `created_by` | ObjectId? | admin `users._id`; null for system demo seeds |
| `created_at` | datetime UTC | set on insert |
| `updated_at` | datetime UTC | set on update |

Indexes:
- `{ is_active: 1, service_categories: 1 }`
- `{ service_area: 1 }`
- `{ seed_key: 1 }` unique + sparse (demo seed idempotency)

Ownership: **not** user-owned. Any authenticated user may read `is_active:true`
entries; only admins create/update/archive. This is an informational directory:
it never models bookings, availability, prices, ratings, or certifications.
`verification_status` is an admin-recorded directory state, not a credential or
certification guarantee. Demo entries are server-marked `is_demo=true` and
return a clearly fictional `demo_notice`.

### 3.7 `feedback`
| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `owner_id` | ObjectId | required |
| `diagnosis_id` | ObjectId | required → `diagnoses._id` owned by same user |
| `helpful` | bool | required (strict; `true` = helpful, `false` = not helpful) |
| `corrected_category` | string? | enum `appliance_category`; user-suggested correction |
| `note` | string? | ≤ 1000, trimmed |
| `review_status` | string | `pending`, `approved`, `rejected`; default `pending` |
| `reviewed_by` | ObjectId? | admin `users._id`; server-set on review |
| `reviewed_at` | datetime UTC? | server-set on review |
| `review_note` | string? | ≤ 1000, admin review note (trimmed) |
| `created_at` | datetime UTC | set on insert |

Indexes:
- `{ owner_id: 1, diagnosis_id: 1 }` unique (one feedback per user per diagnosis)
- `{ diagnosis_id: 1 }` (admin aggregation)
- `{ review_status: 1, created_at: -1 }` (admin review queue)

Feedback is review-only: it is stored in its own collection and **never**
mutates `diagnoses.ai_response` or auto-retrains/updates any model in the MVP.
Admin approve/reject changes only the review fields above and writes an
`audit_logs` entry. Any future training must go through explicit human review.

### 3.8 `audit_logs`
| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `actor_id` | ObjectId? | → `users._id`; null for system |
| `actor_role` | string? | role at time of action |
| `action` | string | e.g. `user.login`, `appliance.delete`, `admin.technician.create` |
| `target_collection` | string? | affected collection |
| `target_id` | ObjectId? | affected document |
| `metadata` | object? | non-sensitive context only |
| `created_at` | datetime UTC | set on insert |

Indexes:
- `{ created_at: -1 }`
- `{ actor_id: 1, created_at: -1 }`

Never log secrets, tokens, passwords, or full request bodies.

### 3.9 `notifications`
| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `owner_id` | ObjectId | required → `users._id` |
| `type` | string | enum `notification_type` |
| `title` | string | generated reminder title |
| `message` | string | generated reminder text |
| `source_type` | string | enum `notification_source_type` |
| `source_id` | string | source maintenance task or warranty id |
| `dedup_key` | string | idempotency key; unique per owner, e.g. `maintenance:{id}:due_7d` |
| `is_read` | bool | default `false` |
| `read_at` | datetime UTC? | server-set on first read; preserved on repeated reads |
| `created_at` | datetime UTC | set on insert |
| `updated_at` | datetime UTC | set on read/update |

Indexes:
- `{ owner_id: 1, dedup_key: 1 }` unique
- `{ owner_id: 1, created_at: -1 }`
- `{ owner_id: 1, is_read: 1 }`

Notes: notifications are generated lazily on authenticated notification
requests (no scheduler) and inserted idempotently per owner + `dedup_key`.
Generation is additionally claimed at most once per owner per UTC day through
`reminder_generation_claims` (see §3.11); if generation raises, the claim is
released so a retry the same day can recover. `GET /notifications/unread-count`
is read-only and never generates reminders or claims a slot. List filters
support `search` (title/message), `unread` (`true|false`), and `type`.
Eligibility: overdue pending maintenance, pending maintenance due within 7 days
(inclusive), and warranties with derived status `expiring_soon` within 30 days.
Deleted records, pending-ineligible statuses, deleted/retired linked
appliances, expired warranties, and `not_started` warranties produce no new
reminders. Deleted tasks/warranties do not remove existing notifications.
Notifications are in-app only; no email/SMS/push delivery is implemented.

### 3.10 `conversations`
| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | PK |
| `owner_id` | ObjectId | required → `users._id` |
| `title` | string | default `Troubleshooting session`, ≤120 |
| `category` | string? | enum `appliance_category` |
| `appliance_id` | ObjectId? | → owned `appliances._id`; validated at creation |
| `appliance_snapshot` | object? | `{ name, category, brand?, model? }` captured at creation |
| `messages` | object[] | embedded on MongoDB; subcollection on Firestore |
| `message_count` | int | bounded message counter |
| `created_at` / `updated_at` | datetime UTC | timestamps |

Message fields: `_id`, `role` (`user` or `assistant`), `content`,
`diagnosis_id?`, `ai_response?` (validated `AIAdvice`), `urgency?`,
`safety_flags[]`, `ai_generated?`, `created_at`. The public message endpoint
accepts `role="user"` only. Assistant turns are written only by the validated
exchange pipeline with `ai_generated=true` and a validated `ai_response`; only
user messages and such trusted assistant turns are passed back to the AI as
context. The user/assistant pair from an exchange is persisted atomically and a
newly created diagnosis is deleted as compensation if the message append fails.
Retention is capped at the latest 10 conversations per owner (oldest is
evicted on the 11th). Indexes: `{ owner_id: 1, created_at: 1 }`.

### 3.11 `reminder_generation_claims`
| Field | Type | Rules |
| --- | --- | --- |
| `_id` | string | `"{owner_id}:{YYYY-MM-DD}"` (UTC day key) |
| `owner_id` | ObjectId | required |
| `day` | string | UTC day key `YYYY-MM-DD` |
| `claimed_at` | datetime UTC | set on insert |

A deterministic `_id` makes the insert an atomic once-per-owner-per-day claim;
the claim document is deleted if reminder generation fails. No extra index is
required beyond the primary key.

## 4. AI response embed schema (`diagnoses.ai_response`)

```json
{
  "summary": "string",
  "possible_causes": [
    { "title": "string", "explanation": "string", "likelihood_label": "low|medium|high" }
  ],
  "safe_checks": ["string"],
  "urgency": "low|medium|high|emergency",
  "safety_warnings": ["string"],
  "recommended_next_steps": ["string"],
  "professional_help_recommended": true,
  "disclaimer": "string"
}
```

Validation: all fields required; arrays bounded (e.g. ≤ 10 causes, ≤ 15 checks);
`likelihood_label` and `urgency` strictly enum; over-long strings rejected or
truncated safely. Output failing validation is treated as provider failure.

## 5. Referential integrity & deletion strategy

- Diagnoses and warranties store an `appliance_snapshot` so history survives
  appliance deletion. Maintenance tasks keep the owner-scoped `appliance_id`
  reference; they remain readable because appliance deletion is also a soft delete.
- `DELETE /api/appliances/{id}` is a **soft delete** (`status: "retired"`), not a
  Mongo `delete_one`, preserving links and history.
- Warranty rows referencing a retired appliance remain readable via the stored
  `appliance_snapshot`.
- No cascading hard deletes. Nothing is dropped.

## 6. Index creation policy

- On backend startup, call `create_index` for every index above.
- `create_index` is idempotent; pre-existing identical indexes are a no-op.
- `DuplicateKeyError` on insert/update → `409 CONFLICT`.
- Index build failures are logged and surfaced at startup; they never trigger
  destructive recovery.

## 7. Seed/reference data

- `appliance_category` values are fixed in code (enum), not a collection, in MVP.
- Technician records are admin-entered example data only; no real personal data
  is committed. Demo seed entries are server-marked `is_demo=true`, return a
  fictional `demo_notice`, and claim no certification, availability, or price.

## 8. Example documents (fake)

```json
// users (password_hash omitted in every API response)
{
  "_id": {"$oid": "64f100000000000000000001"},
  "email": "user@example.com",
  "password_hash": "<argon2id-hash>",
  "full_name": "Example User",
  "role": "user",
  "is_active": true,
  "created_at": "2026-01-01T10:00:00Z",
  "updated_at": "2026-01-01T10:00:00Z"
}
```

```json
// appliances
{
  "_id": {"$oid": "64f100000000000000000002"},
  "owner_id": {"$oid": "64f100000000000000000001"},
  "name": "Living Room AC",
  "category": "air_conditioner",
  "brand": "ExampleBrand",
  "model": "EX-1200",
  "serial_number": "SN-DEMO-0001",
  "location": "Living Room",
  "purchase_date": "2025-06-15",
  "notes": "Example only",
  "status": "active",
  "created_at": "2026-01-01T10:05:00Z",
  "updated_at": "2026-01-01T10:05:00Z"
}
```

```json
// diagnoses
{
  "_id": {"$oid": "64f100000000000000000003"},
  "owner_id": {"$oid": "64f100000000000000000001"},
  "appliance_id": {"$oid": "64f100000000000000000002"},
  "appliance_snapshot": {"name": "Living Room AC", "category": "air_conditioner", "brand": "ExampleBrand", "model": "EX-1200"},
  "symptoms": "AC runs but does not cool the room.",
  "ai_response": {
    "summary": "Example summary.",
    "possible_causes": [
      {"title": "Dirty filter", "explanation": "Restricted airflow can reduce cooling.", "likelihood_label": "medium"}
    ],
    "safe_checks": ["Check and clean the air filter with power off."],
    "urgency": "low",
    "safety_warnings": ["Do not open electrical panels."],
    "recommended_next_steps": ["If unresolved, contact a qualified technician."],
    "professional_help_recommended": false,
    "disclaimer": "Advisory only."
  },
  "urgency": "low",
  "safety_screened": true,
  "safety_flags": [],
  "provider": "example_provider",
  "model": "example-model",
  "status": "completed",
  "created_at": "2026-01-01T10:10:00Z"
}
```

```json
// warranties
{
  "_id": {"$oid": "64f100000000000000000004"},
  "owner_id": {"$oid": "64f100000000000000000001"},
  "appliance_id": {"$oid": "64f100000000000000000002"},
  "appliance_snapshot": {"name": "Kitchen Fridge", "category": "refrigerator", "brand": "ExampleBrand", "model": null},
  "provider_name": "Example Warranty Co",
  "policy_number": "POL-DEMO-0001",
  "coverage_summary": "Covers parts and labor.",
  "starts_on": "2025-06-15",
  "expires_on": "2027-06-15",
  "document_metadata": {"file_name": "policy.pdf", "content_type": "application/pdf", "size_bytes": 1024},
  "created_at": "2026-01-01T10:12:00Z",
  "updated_at": "2026-01-01T10:12:00Z"
}
```
