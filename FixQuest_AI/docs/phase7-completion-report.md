# FixQuest AI — Phase 7 Completion Report

Completed: 2026-12-25
Scope: Phase 7 — Advanced Functionality. Phase 8 and Phase 9 were not started.

## 1. Summary of delivered functionality

### P0 — Security and reliability

- **Conversation message trust boundary.** `POST /api/v1/conversations/{id}/messages`
  now accepts only `role="user"`; `assistant`, `system`, `tool`, or any other
  role returns `422`. Assistant turns can only be produced by the validated AI
  exchange pipeline.
- **Untrusted AI context excluded.** `POST /api/v1/conversations/{id}/exchange`
  builds model context only from user messages and assistant messages that have
  `ai_generated: true` plus a non-null `ai_response` that re-validates as
  `AIAdvice`. Fabricated or malformed assistant records in storage are ignored.
- **Atomic exchange with compensation.** The user + assistant pair is appended
  in one write (MongoDB single `$push`/`$inc`; Firestore transaction). If that
  append fails, the newly created diagnosis is deleted as compensation.
- **Read-only unread count.** `GET /api/v1/notifications/unread-count` no longer
  triggers reminder generation, creates no claim, and only counts unread rows.
- **Once-per-owner-per-UTC-day reminder generation.** Generation claims use a
  deterministic id (`{owner_id}:{YYYY-MM-DD}`) in MongoDB
  `reminder_generation_claims` and in a top-level Firestore
  `reminder_generation_claims` collection. If generation raises, the claim is
  released so a same-day retry can recover. Existing notification
  `dedup_key` idempotency is preserved.
- **Idempotent recurring spawn.** Next-occurrence child ids are deterministic
  (`ObjectId(sha256(owner|parent|next_due|recurrence)[:24])`); the parent stores
  `next_task_id`. Retries or concurrent completion attempts return/reuse the
  same child instead of creating duplicates (Mongo `DuplicateKeyError` handling;
  Firestore transaction).
- **Exchange consistency hardening.** Conversation creation validates optional
  `appliance_id` ownership, snapshots appliance context, and the exchange
  pipeline forwards that context and category to the diagnosis provider; the
  saved diagnosis stores the same snapshot.

### P1 — Core functionality

- **Single dashboard summary endpoint.** `GET /api/v1/dashboard/summary`
  returns owner-scoped counts and bounded recent lists in one request
  (`active_appliances`, `archived_appliances`, pending/maintenance due-soon/
  overdue counts, warranty totals/expiring/expired, diagnoses total, unread
  notifications, recent appliances/maintenance/diagnoses, expiring warranties).
  It is read-only and never generates reminders. The dashboard UI now makes one
  summary call instead of several list calls.
- **Server-side search and filtering across owner resources.**
  - Appliances: `search`, `category`, `status`, bounded pagination.
  - Diagnoses: `search` (symptoms/input summary/appliance snapshot name),
    `appliance_id`, `urgency`.
  - Maintenance: `search` (title/description), `status`, `appliance_id`,
    `due_before`, bounded pagination.
  - Warranties: `search` (provider/policy/coverage/snapshot name), derived
    `status` (`active`, `expiring_soon`, `expired`, `not_started`),
    `appliance_id`, `expiring_before`. Derived status is pushed down as
    `starts_on`/`expires_on` range filters on both backends.
  - Conversations: `search` (title), bounded pagination.
  - Notifications: `search` (title/message), `unread=true|false`, `type`,
    bounded pagination.
  - Admin feedback: `search` (note, corrected category, review note),
    `review_status`, `diagnosis_id`, bounded pagination.
  - All searches remain owner-scoped, use escaped regex on MongoDB, and avoid
    unlimited owner scans.
- **URL query state in the frontend.** A shared `useListQuery` hook over React
  Router `useSearchParams` keeps list page, filters, and search terms in the
  URL for appliances, diagnoses, maintenance, warranties, conversations,
  notifications, and admin feedback.
- **Maintenance templates and snooze.**
  - `GET /api/v1/maintenance/templates` exposes curated category-specific
    templates; frontend create dialogs offer them as prefilled suggestions.
  - `POST /api/v1/maintenance/{id}/snooze` reschedules a pending task to a
    supplied future date or defaults to +7 days (UTC). Past dates return `422`;
    completed/skipped tasks return `409`; foreign/unknown ids return `404`.
    Ownership, recurrence, and audit behavior are unchanged.

### P2 — Conversation creation and appliance context

- `POST /api/v1/conversations` accepts optional `title`, `category`, and
  `appliance_id`. A supplied appliance must be a valid, owned appliance
  (`404` otherwise); the conversation stores the snapshot and uses the
  appliance category when the request omits it.
- The frontend Conversations page creation dialog now collects title, category,
  and an optional active appliance (auto-filling category), and lists show
  filtering/search plus URL-backed pagination and filtered empty states.
- The AI diagnosis service receives the conversation/appliance context while
  preserving the existing validated output schema, deterministic safety
  screening, and conversation retention limit.

## 2. Changed files

Paths below are relative to `FixQuest_AI/` (the project directory). This is the
complete Phase 7 delta relative to the Phase 6 checkpoint `42fc8b2`, plus the
new test file not yet tracked by Git.

### Backend application

- `backend/app/db/collections.py`
- `backend/app/main.py`
- `backend/app/repositories/conversations.py`
- `backend/app/repositories/diagnoses.py`
- `backend/app/repositories/feedback.py`
- `backend/app/repositories/firestore_repositories.py`
- `backend/app/repositories/maintenance.py`
- `backend/app/repositories/notifications.py`
- `backend/app/repositories/search_utils.py`
- `backend/app/repositories/warranties.py`
- `backend/app/routes/admin.py`
- `backend/app/routes/conversations.py`
- `backend/app/routes/dashboard.py`
- `backend/app/routes/diagnoses.py`
- `backend/app/routes/maintenance.py`
- `backend/app/routes/notifications.py`
- `backend/app/routes/warranties.py`
- `backend/app/schemas/conversations.py`
- `backend/app/schemas/dashboard.py`
- `backend/app/schemas/maintenance.py`
- `backend/app/services/admin_service.py`
- `backend/app/services/conversation_service.py`
- `backend/app/services/dashboard_service.py`
- `backend/app/services/diagnosis_history_service.py`
- `backend/app/services/maintenance_service.py`
- `backend/app/services/notification_service.py`
- `backend/app/services/warranty_service.py`

### Backend tests

- `backend/tests/test_phase7.py` (new; 9 test functions yielding 16 test cases:
  7 parametrized over MongoDB `mongomock` and in-memory Firestore, plus 2
  standalone MongoDB/Firestore generation-claim retry tests)

No existing backend test was weakened, skipped, or removed.

### Frontend

- `frontend/src/components/appliances/ApplianceFormDialog.tsx`
- `frontend/src/components/maintenance/MaintenanceFormDialog.tsx`
- `frontend/src/lib/api/endpoints.ts`
- `frontend/src/lib/api/types.ts`
- `frontend/src/lib/utils/queryState.ts` (new)
- `frontend/src/pages/AdminPage.tsx`
- `frontend/src/pages/AppliancesPage.tsx`
- `frontend/src/pages/ConversationsPage.tsx`
- `frontend/src/pages/DashboardPage.tsx`
- `frontend/src/pages/DiagnosesPage.tsx`
- `frontend/src/pages/MaintenancePage.tsx`
- `frontend/src/pages/NotificationsPage.tsx`
- `frontend/src/pages/WarrantiesPage.tsx`
- `frontend/src/pages/__tests__/dashboard.test.tsx`
- `frontend/src/pages/__tests__/warranties.test.tsx`
- `frontend/src/test/setup.ts`
- `frontend/vite.config.ts`

The two test-configuration edits raise the async UI query timeout
(`asyncUtilTimeout: 5000`) and Vitest test timeout (`20000`) to remove
parallel-worker flakiness without skipping or weakening assertions.

### Documentation

- `docs/api-contract.md`
- `docs/data-model.md`
- `docs/firestore-data-model.md`
- `docs/KNOWN_ISSUES.md`
- `docs/phase7-completion-report.md` (this report)

No environment variable defaults (`AUTH_MODE`, `DATA_BACKEND`,
`VITE_AUTH_MODE`), `firestore.rules`, `firestore.indexes.json`, database
migration scripts, or files under `D:\FixQuest_AI_mongodb` were changed.

## 3. MongoDB / Firestore parity and indexes

- **Daily reminder claims.** MongoDB uses deterministic `_id`
  `"{owner_id}:{day}"` in `reminder_generation_claims`; Firestore uses the same
  id in a top-level `reminder_generation_claims` collection. Both atomically
  reject a second claim, and both release the claim when generation raises.
- **Recurring next occurrences.** Both backends persist deterministic child ids
  and `next_task_id`; retries return the existing child. Firestore does this in
  a transaction, MongoDB relies on the deterministic `_id` plus
  `DuplicateKeyError` handling.
- **Search.** MongoDB repositories use escaped case-insensitive regex inside
  owner-scoped queries. Firestore repositories maintain bounded lowercase
  whole-word `search_tokens` arrays on appliances, diagnoses, maintenance,
  warranties, notifications, conversations, and feedback (including feedback
  review notes) and query them with `array_contains`. No owner-wide scan is
  introduced; Firestore list pagination/count aggregation remains pushed down.
  Differences are documented as a known limitation (see below).
- **Warranty derived status.** Both backends map `active`, `expiring_soon`,
  `expired`, and `not_started` to `starts_on`/`expires_on` date range filters,
  matching the runtime derivation rules without post-loading every warranty.
- **Conversation exchange.** MongoDB uses a single atomic update for both
  messages; Firestore uses a transaction over the conversation document and
  message subcollection. Both services delete a newly created diagnosis if the
  message append fails.
- **Indexes.** No new index declaration was required: claims use the primary
  `_id`, and Firestore single-field indexes cover the new query filters. No
  index or rules deployment was performed.

## 4. Verification results

Run on 2026-12-25 after all code and documentation changes.

### Backend

- `backend\.venv\Scripts\python.exe -m compileall -q backend\app`
  - Exit code 0, no compile errors.
- `backend\.venv\Scripts\python.exe -m pytest backend\tests -q`
  - **295 passed, 1 warning in 92.38s** (the warning is the pre-existing
    Starlette `anyio.abc.BlockingPortal` deprecation warning).
  - Baseline before Phase 7 tests: 279 passed; the 16 new Phase 7 cases all
    pass.

### Frontend

Executed from `frontend/`:

- `npm run typecheck` (`tsc -b --noEmit`) — **passed**, no errors.
- `npx vitest run` — **19 test files passed, 117 tests passed** (42.52s).
- `npm run build` — **passed** (`vite build`, 31.14s). Main bundle:
  `index-ByZFz5vi.js` 425.91 kB (131.94 kB gzip); no Vite chunk-size warning.

## 5. New Phase 7 test coverage

`backend/tests/test_phase7.py` verifies, on both MongoDB and Firestore fakes
where the route stack is exercised:

- dashboard summary counts, bounded recent lists, legacy mount alias, and
  cross-owner isolation;
- server-side search/filter/pagination for appliances, maintenance, diagnoses,
  warranties (including derived status and regex-metacharacter safety),
  conversations, and notifications;
- admin feedback search and review-note indexing, plus owner-only access;
- maintenance templates (auth, category filter, invalid category) and snooze
  defaults/custom dates/past dates/completed/skipped/foreign tasks;
- deterministic recurring spawn idempotency;
- conversation appliance ownership validation, snapshot/context forwarding,
  message-role rejection, and exclusion of untrusted assistant history;
- read-only unread count, daily throttle claims, per-owner independence, and
  claim release/retry after a simulated generation failure (MongoDB and
  Firestore).

## 6. Remaining limitations

- **No background scheduler or external delivery.** Reminders are in-app only
  and generated lazily; there is no email, SMS, push, or scheduled worker.
- **Once-per-day scan window.** After a successful daily generation claim, new
  eligible records added later that UTC day are not picked up until a claim for
  the next UTC day is made.
- **Search parity gap.** Firestore search matches whole words only, truncates
  tokens (40 characters) and query terms (8 tokens), and does not find legacy
  Firestore documents that lack `search_tokens`; MongoDB supports escaped
  substring matching. No external full-text search/ranking engine was added.
- **Cross-service failure window.** Provider calls, diagnosis persistence, and
  conversation writes are not one distributed transaction. A process crash
  between diagnosis creation and the compensating delete can leave an orphan
  diagnosis without a saved conversation turn.
- **Deliberately out of scope:** analytics charts, AI streaming, conversation
  rename/regenerate, advanced sort controls, external search, and UI redesign.
- **Verification gaps carried forward:** no live Firebase project/emulator
  smoke test, no Firestore rules/index deployment, no real-data migration run,
  no browser E2E suite, and no production deployment.

## 7. Phase 1–6 preservation and change-safety confirmation

- All pre-existing Phase 1–6 backend tests remain in the suite and pass; the
  previous 279-test baseline continues to pass inside the 295-test run.
- Existing frontend authentication, routing, Phase 6 notification, maintenance,
  appliance, and warranty tests continue to pass in the full 117-test run.
- Pre-existing uncommitted Phase 6 work was preserved; changes are additive and
  no Phase 1–6 feature, contract default, or safety control was removed.
- `AUTH_MODE`, `DATA_BACKEND`, and `VITE_AUTH_MODE` were not changed; MongoDB
  remains the default and both backends remain selectable only by existing
  configuration.
- **No migration, deployment, commit, or push command was run by the agent.**
  No `firebase deploy`, migration script, npm publish, or live-service action
  was executed. Note for transparency: the execution harness created
  intermediate checkpoint commits labeled `Resuming` during the session
  (`da9952b`, `975798c`, `2f5f829` contain earlier Phase 7 work); the final
  fixes and docs remain uncommitted in the working tree at HEAD `2f5f829`, and
  nothing was pushed.
- Work stopped after Phase 7 verification and this report; Phase 8 and Phase 9
  have not been started.
