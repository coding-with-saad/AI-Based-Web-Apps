# FixQuest AI — API Contract

> Status: design contract (Phase 02), verified live in Phase 20. JSON only.
> All examples are **fake** and contain no real secrets or personal data.
>
> **Mount paths:** the canonical implementation mount is `/api/v1` (for example
> `GET /api/v1/health`). A compatibility alias serves the same routers at `/api`
> (`GET /api/health`). Paths written below as `/api/...` are valid through the
> alias; the frontend default base URL is `http://127.0.0.1:8000/api` and callers
> append `/v1/...`. Both mounts were exercised in Phase 20.

## 1. Conventions

- **Content-Type:** `application/json` (requests and responses).
- **Auth:** `Authorization: Bearer <jwt>` on every protected route.
- **IDs:** ObjectId serialized as string `id`; never expose `_id`.
- **Timestamps:** ISO 8601 UTC with `Z`.
- **Pagination:** query params `page` (≥1, default 1) and `page_size`
  (1–100, default 20); out-of-range values → `422`.
- **Filtering/sorting:** only documented params; unknown params ignored.
- **Search (`search?`):** server-side and owner-scoped where applicable.
  MongoDB matches case-insensitive substrings with regex metacharacters
  escaped; Firestore matches lowercase whole-word `search_tokens` (see
  `docs/firestore-data-model.md`), so prefix/substring searches may differ.
  Legacy Firestore documents without `search_tokens` are not matched.
- **Versioning:** `/api/v1` is the canonical mount for the MVP; `/api` remains a
  compatibility alias for the same handlers. No other versions exist yet.

### Enums (shared)
`role`: `user|admin` — `appliance_category`:
`air_conditioner|refrigerator|washing_machine|electronics|other` —
`urgency`: `low|medium|high|emergency` — `likelihood_label`: `low|medium|high` —
`maintenance_status`: `pending|completed|skipped` —
`recurrence`: `none|monthly|quarterly|semi_annual|annual` —
`appliance_status`: `active|retired`.

## 2. Common formats

### 2.1 Success
- Single resource: the resource object.
- List: paginated envelope.
```json
{
  "items": [],
  "page": 1,
  "page_size": 20,
  "total": 0,
  "total_pages": 0
}
```
- Create: `201` with the created resource.
- Delete (soft): `200` with `{ "id": "...", "status": "retired" }` or `204`.
  (Contract: `DELETE /api/appliances/{id}` returns `200` with updated status.)
- Other deletes: `204 No Content`.

### 2.2 Error envelope (all failures)
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": [
      { "field": "symptoms", "message": "This field is required." }
    ]
  },
  "request_id": "trace-123"
}
```
Every response carries an `X-Request-ID` header. The same value appears as
`request_id`. A client-supplied `X-Request-ID` is echoed only if it matches
`[A-Za-z0-9._-]{1,128}`; otherwise the server generates a new one. Error
messages are safe/generic — no stack traces, exception text, or input values.

| Code | HTTP | Meaning |
| --- | --- | --- |
| `VALIDATION_ERROR` | 422 | Bad body/query/path |
| `UNAUTHORIZED` | 401 | Missing/invalid/expired token |
| `FORBIDDEN` | 403 | Authenticated but not allowed |
| `NOT_FOUND` | 404 | Missing or not owned |
| `CONFLICT` | 409 | Duplicate email / unique constraint |
| `RATE_LIMITED` | 429 | Too many requests (if enabled) |
| `AI_UNAVAILABLE` | 503 | AI provider failed/timed out |
| `INTERNAL_ERROR` | 500 | Unexpected; no internals leaked |

## 3. Health

### `GET /api/health` — public
```json
{ "status": "ok", "version": "0.1.0", "time": "2026-01-01T00:00:00Z" }
```

### `GET /api/health/ready` — public
```json
{ "status": "ok", "database": "ok" }
```
`503` with `{"status":"degraded","database":"error"}` if DB ping fails.

## 4. Auth

### `POST /api/auth/register` — public
Request:
```json
{ "email": "user@example.com", "password": "ExamplePass123!", "full_name": "Example User" }
```
Rules: valid email; password 8–128 chars; `full_name` 1–120. Duplicate email →
`409`. Response `201`:
```json
{ "id": "64f100000000000000000001", "email": "user@example.com", "full_name": "Example User", "role": "user", "created_at": "2026-01-01T00:00:00Z" }
```

### `POST /api/auth/login` — public
Request: `{ "email": "user@example.com", "password": "ExamplePass123!" }`
Response `200`:
```json
{ "access_token": "<jwt>", "token_type": "bearer", "expires_in": 3600 }
```
Wrong credentials or inactive user → `401 UNAUTHORIZED` (same message; no user
enumeration).

### `GET /api/auth/me` — auth
```json
{ "id": "64f100000000000000000001", "email": "user@example.com", "full_name": "Example User", "role": "user", "is_active": true, "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-01T00:00:00Z" }
```

### `PATCH /api/auth/me` — auth
Request (any subset; at least one change):
```json
{ "full_name": "New Name", "current_password": "ExamplePass123!", "new_password": "NewPass123!" }
```
- `full_name` updates display name.
- Password change requires `current_password` verification; wrong current
  password → `400 VALIDATION_ERROR`.
- Only `full_name` and password are mutable; `role`, `email`, `is_active` are
  rejected (`422`) — clients cannot escalate privileges.
Response `200` same shape as `/me`. Never returns `password_hash`.

## 5. Appliances (owner-scoped)

### `GET /api/appliances` — auth
Query: `page`, `page_size`, `category?`, `status?` (`active|retired`),
`search?` (server-side match on name/brand/model). Always filtered by
`owner_id` with bounded pagination.
Response `200`: paginated list of appliance objects.

### `POST /api/appliances` — auth
Request:
```json
{ "name": "Living Room AC", "category": "air_conditioner", "brand": "ExampleBrand", "model": "EX-1200", "serial_number": "SN-DEMO-0001", "location": "Living Room", "purchase_date": "2025-06-15", "notes": "Example only" }
```
Response `201`: appliance object with `id`, `status:"active"`, timestamps.

### `GET /api/appliances/{id}` — auth
Response `200` appliance object, or `404` if missing/not owned.

### `PUT /api/appliances/{id}` — auth
Partial-friendly update of editable fields (`name`, `category`, `brand`, `model`,
`serial_number`, `location`, `purchase_date`, `notes`, `status`). `owner_id` is
immutable and client-supplied owner fields are rejected. At least one field is
required; `name`/`category` cannot be null. Response `200` updated object.

### `DELETE /api/appliances/{id}` — auth
Soft delete → `200`:
```json
{ "id": "64f100000000000000000002", "status": "retired" }
```
The document is retained and still readable by the owner (for history);
historical diagnoses are preserved via snapshots/references. Default list shows
`active` only; use `?status=retired` to see archived items.

## 5.1 Dashboard summary (owner-scoped)

### `GET /api/dashboard/summary` - auth

One bounded, owner-scoped call replaces the previous multi-request dashboard
load. Returns truthful counts plus short recent lists (no placeholder zeroes):

```json
{
  "active_appliances": 2,
  "archived_appliances": 1,
  "pending_maintenance": 3,
  "maintenance_due_soon": 1,
  "maintenance_overdue": 1,
  "warranties_total": 4,
  "warranties_expiring_soon": 1,
  "warranties_expired": 1,
  "diagnoses_total": 7,
  "unread_notifications": 2,
  "recent_appliances": [],
  "recent_maintenance": [],
  "recent_diagnoses": [],
  "expiring_warranties": []
}
```

`recent_appliances` (latest 4 active), `recent_maintenance` (latest 5 pending),
`recent_diagnoses` (latest 4), and `expiring_warranties` (latest 3 with derived
status `expiring_soon`) are bounded. The endpoint is read-only and never
triggers reminder generation. Overdue tasks are excluded from
`maintenance_due_soon` (it counts pending tasks due today through the next 7
days). The UI label "upcoming maintenance" uses this due-soon count.

## 6. Diagnoses (owner-scoped) + AI

### `POST /api/diagnoses` — auth
Request:
```json
{ "appliance_id": "64f100000000000000000002", "symptoms": "AC runs but does not cool the room." }
```
- `symptoms` required, trimmed, 1–2000 chars.
- Either `appliance_id` (owned, active) or `category` (enum) may be provided;
  if `appliance_id` is given it wins. At least one context field recommended.
- If `appliance_id` is not owned/valid → `404`.
- Hazardous symptom text triggers deterministic safety overrides (§6.2).
- Provider unavailable → `503 AI_UNAVAILABLE`; no fabricated response.

Response `201`:
```json
{
  "id": "64f100000000000000000003",
  "appliance_id": "64f100000000000000000002",
  "appliance_snapshot": { "name": "Living Room AC", "category": "air_conditioner", "brand": "ExampleBrand", "model": "EX-1200" },
  "symptoms": "AC runs but does not cool the room.",
  "input_summary": "AC runs but does not cool the room.",
  "ai_response": {
    "summary": "Example summary.",
    "possible_causes": [
      { "title": "Dirty filter", "explanation": "Restricted airflow reduces cooling.", "likelihood_label": "medium" }
    ],
    "safe_checks": ["Check and clean the air filter with power off."],
    "urgency": "low",
    "safety_warnings": ["Do not open electrical panels."],
    "recommended_next_steps": ["If unresolved, contact a qualified technician."],
    "professional_help_recommended": false,
    "disclaimer": "Advisory only; not a confirmed diagnosis."
  },
  "urgency": "low",
  "safety_screened": true,
  "safety_flags": [],
  "ai_generated": true,
  "provider": "example_provider",
  "model": "example-model",
  "schema_version": "ai-advice-v1",
  "prompt_version": "prompt-v1",
  "status": "completed",
  "created_at": "2026-01-01T00:10:00Z"
}
```

Persisted fields: owner (`owner_id`, never returned), appliance reference and
snapshot, full symptoms + `input_summary`, validated `ai_response`, provider and
model ids (never secrets), `schema_version`, `prompt_version`, `safety_*`,
`ai_generated`, `status`, and UTC timestamps. History is immutable.

### 6.1 AI response schema (validated, strict)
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
All fields required. Bounds: ≤10 causes, ≤15 safe checks, ≤15 next steps, ≤15
warnings; strings capped. Invalid output = provider failure (`503`).

### 6.2 Deterministic safety screening
Runs regardless of provider. Hazard signals include: smoke, sparks, burning
smell, electric shock, gas smell, severe overheating, exposed wiring, water +
electricity, refrigerant leakage.

On match:
- `urgency` forced to `high` or `emergency`;
- safety warnings prepended;
- `safe_checks` restricted to non-contact actions (keep distance, stop use only
  if safe, ventilate, call qualified/emergency help);
- `professional_help_recommended = true`;
- `safety_flags` lists matched keys.

Blocked advice (never emitted): opening electrical panels, touching wiring,
bypassing safety devices, handling refrigerants, working on gas lines, risky
repairs. If provider is down **and** input is hazardous, return a deterministic
safety-only response (clearly labeled, `professional_help_recommended=true`),
not an AI diagnosis.

### `GET /api/diagnoses` — auth
Query: `page`, `page_size`, `appliance_id?`, `urgency?`, `search?` (matches
symptoms, input summary, or appliance snapshot name). Owner-scoped, newest
first. Returns a `Page` envelope of diagnosis objects (same shape as above).
Invalid `appliance_id` → `422`; invalid `urgency` → `422`.

### `GET /api/diagnoses/{id}` — auth
Returns one diagnosis the caller owns, or `404` (also for invalid ids and
cross-user access). Reopenable even after the appliance is soft-deleted, because
the snapshot is stored on the diagnosis.

### 6.3 AI troubleshooting conversations (owner-scoped, retention-capped)

- `POST /api/conversations` - auth. Body: `title?` (<=120 chars), `category?`
  (appliance enum), `appliance_id?`. If `appliance_id` is supplied it must be a
  valid ObjectId owned by the caller (`404` otherwise); the server snapshots
  `{ name, category, brand?, model? }` and derives `category` from the
  appliance when omitted. Creates a conversation and returns `201` with the
  conversation detail (`messages: []`, including `appliance_id`). If the caller
  already has 10, the oldest one is permanently deleted first (exactly one
  eviction on the 11th).
- `GET /api/conversations` - auth. `page`, `page_size`, `search?` (title).
  Newest first. Returns `{ items, total, retention_limit, retention_notice }`.
- `GET /api/conversations/{id}` - auth. Returns the conversation and its
  messages, or `404` for invalid ids and cross-user access.
- `POST /api/conversations/{id}/messages` - auth. Body:
  `{ "role": "user", "content": "..." }` (content <=4000 chars). Only
  `role="user"` is accepted; `assistant`, `system`, or any other role is
  rejected with `422` because assistant turns may only come from the validated
  AI pipeline. Returns `201` with the created message. Cross-user writes -> `404`.
- `POST /api/conversations/{id}/exchange` - auth. Body: `{ "content": "..." }`
  (<=4000 chars). Runs the validated, safety-screened AI pipeline using the
  linked appliance context/snapshot (when present), the conversation category,
  and a compact tail of prior messages as context. Only user messages and
  assistant messages that are `ai_generated: true` with a non-null
  `ai_response` that re-validates as `AIAdvice` are included in model context;
  unvalidated/injected assistant records are ignored. Returns `201` with
  `{ user_message, assistant_message, diagnosis }`. The user/assistant pair is
  appended atomically; if that append fails the newly created diagnosis is
  deleted as compensation. The assistant message carries the structured
  `ai_response`, `urgency`, `safety_flags`, `ai_generated`, and a
  `diagnosis_id`; that saved diagnosis is owner-scoped, records the linked
  `appliance_id`/`appliance_snapshot`, and accepts the normal feedback
  endpoint. If the provider is unavailable, returns `503 AI_UNAVAILABLE` and
  saves nothing (no fabricated answer). Hazardous input can return deterministic
  safety-only guidance (`ai_generated: false`). Cross-user access -> `404`.
- `DELETE /api/conversations/{id}` - auth. Deletes one conversation the caller
  owns (including Firestore messages); `204` on success, `404` otherwise.

Retention applies only to conversations. Diagnoses, appliances, maintenance
tasks, warranties, feedback, technicians, and audit logs are not capped.

## 7. Feedback

### `POST /api/diagnoses/{id}/feedback` — auth
Request:
```json
{ "helpful": false, "corrected_category": "refrigerator", "note": "Optional note." }
```
- `helpful` required boolean (strict; strings rejected with `422`).
- `corrected_category` optional enum; `note` optional, ≤1000 chars.
- Diagnosis must be owned → else `404`.
- Second feedback for same diagnosis → `409 CONFLICT`.
- Feedback is stored separately and **never** changes the saved AI output or
  triggers model retraining.
Response `201`:
```json
{ "id": "64f100000000000000000005", "diagnosis_id": "64f100000000000000000003", "helpful": false, "corrected_category": "refrigerator", "note": "Optional note.", "created_at": "2026-01-01T00:20:00Z" }
```

## 8. Maintenance (owner-scoped)

`due_date` is **date-only** (UTC calendar date). `completed_at` and record
timestamps are UTC datetimes. Due indicators are computed server-side.

### `GET /api/maintenance` — auth
Query: `page`, `page_size`, `status?` (`pending|completed|skipped`),
`appliance_id?`, `due_before?` (date, inclusive), `search?` (title or
description). Paginated, ordered by `due_date` ascending then `created_at`.
Invalid `appliance_id`/date → `422`.

### `POST /api/maintenance` — auth
Request:
```json
{ "appliance_id": "64f100000000000000000002", "title": "Clean AC filter", "description": "Example task.", "category": "air_conditioner", "due_date": "2026-02-01", "recurrence": "quarterly" }
```
- `title` 1–120; `description` ≤2000; `category` optional enum;
  `due_date` required; `recurrence` ∈ `none|monthly|quarterly|semi_annual|annual`
  (default `none`).
- `appliance_id` optional; must be owned → else `404`.
- New tasks are always `pending`; `completed_at` is `null`.
Response `201` task object:
```json
{
  "id": "64f100000000000000000006",
  "appliance_id": "64f100000000000000000002",
  "title": "Clean AC filter",
  "description": "Example task.",
  "category": "air_conditioner",
  "due_date": "2026-02-01",
  "recurrence": "quarterly",
  "status": "pending",
  "completed_at": null,
  "is_overdue": false,
  "is_upcoming": false,
  "days_until_due": 21,
  "created_at": "2026-01-11T00:00:00Z",
  "updated_at": "2026-01-11T00:00:00Z"
}
```
`is_overdue` = pending and due before today. `is_upcoming` = pending and due
within the next 7 days (inclusive of today). `days_until_due` is signed.

### `GET /api/maintenance/templates` - auth
Returns curated, category-specific care task templates (no owner data):
```json
{ "items": [ { "id": "ac-filter", "category": "air_conditioner",
  "title": "Clean or replace the AC filter", "description": "...",
  "recurrence": "quarterly", "default_offset_days": 0 } ] }
```
Optional `category?` filters the list; an unknown category returns `422`.
Templates are suggestions only and are not stored until the client creates
a task through `POST /api/maintenance` (which still validates ownership,
dates, recurrence, and audit rules normally).

### `GET /api/maintenance/{id}` - auth
Task or `404` (invalid/unknown/foreign ids).

### `PUT /api/maintenance/{id}` — auth
Update `title`, `description`, `category`, `due_date`, `recurrence`, `status`,
or unlink `appliance_id` (send `null`). At least one field required. `title`,
`due_date`, `recurrence`, and `status` cannot be null.
Status transitions: any of `pending`/`completed`/`skipped` may be set;
entering `completed` sets `completed_at` (first time), leaving it clears
`completed_at`. Editing status here does **not** create the next occurrence.
Response `200`.

### `POST /api/maintenance/{id}/complete` — auth
Marks `status:"completed"`, sets `completed_at`, and for a recurring task
creates the **next pending occurrence** (date advanced by calendar month,
clamped to month length) exactly once. Completing an already completed task or
a skipped task → `409 CONFLICT`. Response `200` task.

### `POST /api/maintenance/{id}/snooze` - auth
Request: `{ "due_date": "YYYY-MM-DD" }`; body may be `{}` to snooze for the
default 7 days from today (UTC). Reschedules a `pending` task's `due_date`
and keeps its ownership, recurrence, and audit semantics. A past date returns
`422`; snoozing a `completed` or `skipped` task returns `409 CONFLICT`;
unknown/foreign ids return `404`. Response `200` updated task.

### `DELETE /api/maintenance/{id}` - auth
Soft-deletes the owner's task (record retained, hidden from list/detail). `204`;
unknown/foreign ids → `404`.

> No push, email, or SMS reminders are sent or claimed. The UI shows in-app
> `is_overdue`/`is_upcoming` indicators only until a real scheduler/delivery
> system exists.

## 9. Warranties (owner-scoped)

### `GET /api/warranties` — auth
Query: `page`, `page_size`, `appliance_id?`, `expiring_before?` (date,
inclusive), `status?` (server-derived: `active`, `expiring_soon`, `expired`,
`not_started`), `search?` (provider name, policy number, coverage summary, or
appliance snapshot name). Paginated, ordered by `expires_on` ascending.
Invalid `appliance_id`/date/status → `422`.

### `POST /api/warranties` — auth
Request:
```json
{
  "appliance_id": "64f100000000000000000002",
  "provider_name": "Example Warranty Co",
  "policy_number": "POL-DEMO-0001",
  "coverage_summary": "Covers parts and labor.",
  "starts_on": "2025-06-15",
  "expires_on": "2027-06-15",
  "document": { "file_name": "policy.pdf", "content_type": "application/pdf", "size_bytes": 1024 }
}
```
- `provider_name` required 1–120; `policy_number` ≤120; `coverage_summary` ≤2000.
- `starts_on` and `expires_on` required date-only; `expires_on >= starts_on`.
- `appliance_id` optional; must be owned → else `404`. The appliance snapshot is
  captured server-side.
- `document` is **metadata only**. No file bytes, URLs, or storage paths are
  accepted (`document_upload_available` is `false`).
Response `201`:
```json
{
  "id": "64f100000000000000000007",
  "appliance_id": "64f100000000000000000002",
  "appliance_snapshot": { "name": "Kitchen Fridge", "category": "refrigerator", "brand": "ExampleBrand", "model": null },
  "provider_name": "Example Warranty Co",
  "policy_number": "POL-DEMO-0001",
  "coverage_summary": "Covers parts and labor.",
  "starts_on": "2025-06-15",
  "expires_on": "2027-06-15",
  "status": "active",
  "days_until_expiry": 240,
  "document": { "file_name": "policy.pdf", "content_type": "application/pdf", "size_bytes": 1024 },
  "document_upload_available": false,
  "created_at": "2026-01-01T00:00:00Z",
  "updated_at": "2026-01-01T00:00:00Z"
}
```

Derived `status` (server-side, never client-supplied):
- `not_started` — `starts_on > today`;
- `expired` — `expires_on < today`;
- `expiring_soon` — expires today or within **30 days**;
- `active` — otherwise.
`days_until_expiry` is signed (negative when expired).

### `GET /api/warranties/{id}` — auth
Warranty or `404` (invalid/unknown/foreign ids). Snapshot remains readable after
the appliance is soft-deleted.

### `PUT /api/warranties/{id}` — auth
Update `provider_name`, `policy_number`, `coverage_summary`, `starts_on`,
`expires_on`, `document`, or link/unlink `appliance_id` (send `null`). At least
one field required; `provider_name`, `starts_on`, `expires_on` cannot be null.
The effective (merged) date range is re-validated. Response `200`.

### `DELETE /api/warranties/{id}` — auth
Soft-deletes the owner's warranty (record retained, hidden from list/detail).
`204`; unknown/foreign ids → `404`.

> **Uploads unavailable:** secure file storage is not configured. Only document
> metadata is stored; there is no upload/download endpoint and no insecure file
> handling.

## 9.1 In-app notifications (owner-scoped, in-app only)

> In-app only. No email, SMS, or push delivery exists, and no background
> scheduler runs. Eligible reminders are generated lazily at most once per
> owner per UTC day when an authenticated request triggers generation.

Enums: `notification_type`: `maintenance_due`,
`overdue_maintenance`, `warranty_expiry`; `notification_source_type`:
`maintenance_task`, `warranty`.

Notification object:
```json
{
  "id": "64f100000000000000000010",
  "type": "maintenance_due",
  "title": "Maintenance due soon",
  "message": "\"Clean filter\" is due in 3 days (2026-06-20).",
  "source_type": "maintenance_task",
  "source_id": "64f100000000000000000004",
  "dedup_key": "maintenance:64f100000000000000000004:due_7d",
  "is_read": false,
  "read_at": null,
  "created_at": "2026-06-17T10:00:00Z",
  "updated_at": "2026-06-17T10:00:00Z"
}
```

Eligibility and deduplication:
- `overdue_maintenance`: `pending` maintenance task with `due_date < today`;
  dedup key `maintenance:{task_id}:overdue`.
- `maintenance_due`: `pending` maintenance task with `0 <= days_until_due <= 7`;
  dedup key `maintenance:{task_id}:due_7d`.
- `warranty_expiry`: warranty with derived status `expiring_soon` (expires
  today or within 30 days); dedup key `warranty:{warranty_id}:expiry_30d`.
- Soft-deleted tasks/warranties, non-pending tasks (completed/skipped),
  deleted/retired linked appliances, expired warranties, and `not_started`
  warranties are skipped. Unlinked tasks/warranties remain eligible.
- Duplicate generation for the same owner + dedup key is a no-op, including
  under concurrent requests.
- Generation is claimed once per owner per UTC day (MongoDB collection
  `reminder_generation_claims`; Firestore top-level
  `reminder_generation_claims`). If generation raises, the claim is released so
  a later retry the same day can recover. A successful claim is not re-scanned
  until the next UTC day even if new eligible records were added meanwhile.

### `GET /api/notifications` - auth
Query: `page`, `page_size`, `search?` (title or message), `unread?`
(`true|false`), `type?` (`maintenance_due|overdue_maintenance|warranty_expiry`).
Paginated newest first. Triggers daily-throttled reminder generation for the
caller before listing. Response `200`: paginated notifications envelope.

### `GET /api/notifications/unread-count` - auth
Read-only. Never generates reminders or claims a generation slot; returns
`200`:
```json
{ "unread_count": 2 }
```

### `POST /api/notifications/generate` - auth
Explicitly attempts reminder generation for the caller. Returns `200`:
```json
{ "created": 1, "unread_count": 3 }
```
Returns `created: 0` when today's claim already exists. The same once-per-day
claim applies to the list endpoint above.

### `POST /api/notifications/{id}/read` - auth
Marks one owned notification read. Idempotent: re-reading preserves the
original `read_at`. Returns `200` with the notification object;
invalid/unknown/foreign ids -> `404`.

### `POST /api/notifications/read-all` - auth
Marks all owned unread notifications read. Returns `200`:
```json
{ "updated": 2, "unread_count": 0 }
```
Repeating the call returns `{ "updated": 0, "unread_count": 0 }`.

## 10. Technician directory (informational)

> Not a marketplace. No bookings, availability, prices, ratings, or
> certifications are modeled or claimed. `verification_status` is an
> admin-recorded directory state (`unverified` by default), not a credential
> guarantee.

### `GET /api/technicians` — auth
Query: `page`, `page_size`, `category?` (service category), `service_area?`
(case-insensitive). Only `is_active:true` entries. Ordered by `name`.
Response `200`: paginated technician objects without `created_by`/`seed_key`.
Archived/unknown ids → `404`.

Response item:
```json
{
  "id": "64f100000000000000000008",
  "name": "Example Appliance Services",
  "business_name": "Example Services LLC",
  "service_categories": ["air_conditioner", "refrigerator"],
  "service_area": "Example City",
  "contact_phone": "+1-555-0100",
  "contact_email": "contact@example.com",
  "description": "Example directory entry.",
  "verification_status": "unverified",
  "verified_at": null,
  "is_active": true,
  "is_demo": false,
  "demo_notice": null,
  "archived_at": null,
  "created_at": "2026-01-01T00:00:00Z",
  "updated_at": "2026-01-01T00:00:00Z"
}
```

## 11. Admin (role=admin)

> Every route below re-checks the **DB role** on each request; a JWT role claim
> is never trusted. Anonymous → `401`; non-admin → `403`. Sensitive writes
> append an `audit_logs` entry with actor id/role and UTC timestamp.

### `GET /api/admin/users` — admin
Query: `page`, `page_size`, `search?` (email/full name substring), `role?`
(`user|admin`), `is_active?`. Paginated users ordered newest first. Response
contains only `id`, `email`, `full_name`, `role`, `is_active`, `created_at`,
`updated_at`; **never** password hashes or tokens.

### `PATCH /api/admin/users/{id}` — admin
Request: `{ "role": "admin", "is_active": false }` (at least one; non-null).
Guards (`409`): an admin cannot demote/deactivate their own account, and the
last active admin cannot be removed. Response `200` updated minimal user.
Audit action: `admin.user.update` (metadata lists changed field names only).

### `GET /api/admin/stats` — admin
Bounded count-only aggregates:
```json
{
  "users_total": 42, "users_active": 40, "admins_total": 2, "admins_active": 2,
  "appliances_total": 120, "appliances_active": 110,
  "diagnoses_total": 300, "maintenance_tasks_total": 90, "warranties_total": 30,
  "technicians_total": 5, "technicians_active": 4, "technicians_demo": 3,
  "feedback_total": 80, "feedback_pending": 12, "feedback_approved": 60,
  "feedback_rejected": 8, "audit_logs_total": 150
}
```

### `GET /api/admin/feedback` — admin
Query: `page`, `page_size`, `review_status?` (`pending|approved|rejected`),
`diagnosis_id?`, `search?` (feedback note, corrected category, or review
note). Paginated newest first. Includes feedback content, owner id,
and review fields; no user email/password data.

### `POST /api/admin/feedback/{id}/review` — admin
Request: `{ "decision": "approved" | "rejected", "note": "optional ≤1000" }`.
Sets `review_status`, `reviewed_by`, `reviewed_at`, `review_note`. Never mutates
the diagnosis or AI output. Audit action: `admin.feedback.review` (metadata
contains only the decision). Unknown id → `404`.

### `GET /api/admin/audit-logs` — admin
Query: `page`, `page_size`, `action?`. Paginated newest first; entries expose
actor id/role, action, target collection/id, non-sensitive metadata, timestamp.
Secrets, tokens, passwords, and full request bodies are never stored.

### Technician management (admin)
- `GET /api/admin/technicians` — query `page`, `page_size`, `is_active?`,
  `category?`, `service_area?`; includes archived entries.
- `GET /api/admin/technicians/{id}` — any entry (active or archived).
- `POST /api/admin/technicians` — create. Body: `name`, `business_name?`,
  `service_categories` (≥1), `service_area`, `contact_phone?`, `contact_email?`,
  `description?`, `verification_status?` (default `unverified`). Response `201`.
  Server-owned `is_active`, `is_demo`, `archived_at`, `created_by` are rejected.
- `PUT /api/admin/technicians/{id}` — update content fields, set
  `verification_status`, or set `is_active:true` to republish. Response `200`.
- `POST /api/admin/technicians/{id}/archive` — archive (`is_active:false`,
  `archived_at` set), idempotent. Response `200`.
- `DELETE /api/admin/technicians/{id}` — contract-compatible soft archive;
  never hard-deletes. Response `200`.

Technician create/update/archive/delete append audit actions
`admin.technician.create`, `admin.technician.update`,
`admin.technician.archive`.

Demo entries: `scripts/seed_demo_technicians.py --yes` idempotently inserts
fictional entries with `is_demo:true` and a derived `demo_notice`; they default
to `verification_status:"unverified"` and claim no real certification,
availability, or price. The admin API cannot set `is_demo`.

## 12. Status code matrix

| Route group | 200 | 201 | 204 | 401 | 403 | 404 | 409 | 422 | 503 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| health | ✓ | | | | | | | | |
| auth | ✓ | ✓ | | ✓ | | | ✓ | ✓ | |
| appliances | ✓ | ✓ | | ✓ | | ✓ | | ✓ | |
| diagnoses | ✓ | ✓ | | ✓ | | ✓ | | ✓ | ✓ |
| feedback | | ✓ | | ✓ | | ✓ | ✓ | ✓ | |
| maintenance | ✓ | ✓ | ✓ | ✓ | | ✓ | | ✓ | |
| warranties | ✓ | ✓ | ✓ | ✓ | | ✓ | | ✓ | |
| notifications | yes | | | yes | | yes | | yes | |
| technicians | ✓ | ✓ | | ✓ | ✓ | ✓ | | ✓ | |
| admin | ✓ | ✓ | | ✓ | ✓ | ✓ | ✓ | ✓ | |

## 13. Example flow (fake)

```
POST /api/auth/register   → 201 {id, ...}
POST /api/auth/login      → 200 {access_token, ...}
POST /api/appliances      → 201 {appliance}
POST /api/diagnoses       → 201 {diagnosis with ai_response}
POST /api/diagnoses/{id}/feedback → 201 {feedback}
GET  /api/diagnoses?page=1&page_size=20 → 200 {items,...}
```
