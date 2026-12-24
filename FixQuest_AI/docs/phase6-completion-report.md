# Phase 6 Completion Report — Additional Modules

Date: 2026-12-24
Status: **Phase 6 implemented and verified locally. Phase 7 not started.**

## 1. Scope delivered

- Confirmed maintenance and warranty delete actions in the frontend, wired to
  the existing owner-scoped `DELETE` endpoints.
- In-app Notifications / Reminders subsystem for MongoDB and Firestore:
  generation, owner-scoped listing, unread count, mark-one-read, and
  mark-all-read.
- Notification center page and unread badges in the sidebar navigation and
  topbar.
- Backend, Firestore parity, isolation, dedup/concurrency, frontend delete,
  notification, and Profile form tests.
- Firestore index cleanup: removed the rejected `appliances/status`
  `COLLECTION_GROUP` entry; no new composite notification index was required.
- API contract, data model, Firestore data model, and known-issues docs updated.

Out of scope and not performed: email/SMS/push delivery, background scheduler,
migration, deployment, index/rules deployment, commit, push, or Phase 7.

## 2. Backend changes

### Data and indexes

- `backend/app/db/collections.py`: added `NOTIFICATIONS = "notifications"` and
  registered it in `ALL_COLLECTIONS`.
- `backend/app/db/indexes.py`: added Mongo indexes:
  - `{ owner_id: 1, dedup_key: 1 }` unique (`uniq_notifications_owner_dedup`)
  - `{ owner_id: 1, created_at: -1 }` (`notifications_owner_created`)
  - `{ owner_id: 1, is_read: 1 }` (`notifications_owner_read`)

### Repository and service

- `backend/app/repositories/notifications.py`: owner-scoped Mongo repository.
  `create_if_absent` deduplicates per owner + `dedup_key` using a per-owner
  process lock plus the unique index and `DuplicateKeyError` handling.
- `backend/app/repositories/firestore_repositories.py`: added
  `FirestoreNotificationRepository` using owner subcollections
  (`users/{owner_id}/notifications`) and transactional `unique_keys` idempotency
  (`notifications_dedup:<sha256>`).
- `backend/app/services/notification_service.py`: eligibility and reminder
  generation:
  - overdue pending maintenance (`due_date < today`) → `overdue_maintenance`
  - pending maintenance within 7 days inclusive → `maintenance_due`
  - warranties with derived status `expiring_soon` within 30 days →
    `warranty_expiry`
  - skips soft-deleted tasks/warranties, non-pending tasks, removed or retired
    linked appliances, expired warranties, and `not_started` warranties
  - dedup keys: `maintenance:{id}:overdue`, `maintenance:{id}:due_7d`,
    `warranty:{id}:expiry_30d`
  - generation runs only on authenticated notification requests (no scheduler).
- `backend/app/schemas/notifications.py`: notification enums, response models,
  unread-count, mark-all-read, and generation responses.
- `backend/app/routes/notifications.py`: authenticated routes:
  - `GET /api/v1/notifications` (paginated; triggers idempotent generation)
  - `GET /api/v1/notifications/unread-count` (triggers generation)
  - `POST /api/v1/notifications/generate`
  - `POST /api/v1/notifications/{id}/read` (idempotent; invalid/foreign → `404`)
  - `POST /api/v1/notifications/read-all` (idempotent)
- `backend/app/core/deps.py`: added `get_notification_repository` selecting
  Mongo or Firestore.
- `backend/app/main.py`: mounted the notifications router under both `/api/v1`
  and the compatibility `/api` prefix.

### Firestore index configuration

- `firestore.indexes.json`: removed the rejected single-field
  `appliances` / `COLLECTION_GROUP` / `status` entry. Existing valid indexes were
  preserved.
- Notifications are queried only via owner subcollection paths with
  single-field filters/orderings (`dedup_key`, `is_read`, `created_at`), covered
  by Firestore's automatic single-field indexes; therefore no notification
  composite index was added.
- No index or rules deployment was run.

## 3. Frontend changes

- Added confirmed delete flows to:
  - `frontend/src/pages/MaintenancePage.tsx` — delete action, `ConfirmDialog`,
    success/error feedback, loading state, refresh, and page fallback when
    deleting the last item on a later page.
  - `frontend/src/pages/WarrantiesPage.tsx` — delete action, confirmation,
    success/error feedback, loading state, refresh, and page fallback.
  - `frontend/src/pages/WarrantyDetailPage.tsx` — delete action, confirmation,
    success/error feedback, and navigation to `/app/warranties` on success.
- Added notification API/types:
  - `frontend/src/lib/api/types.ts`: notification types and responses.
  - `frontend/src/lib/api/endpoints.ts`: `notificationsApi`.
- Added in-app notification center:
  - `frontend/src/pages/NotificationsPage.tsx`: paginated list, loading,
    empty, error/retry, success toasts, mark-one-read, mark-all-read, and links
    to source warranty/maintenance views. UI states explicitly that no email,
    SMS, or push messages are sent.
  - `frontend/src/lib/notifications/NotificationCenterContext.tsx`: shared
    unread count with refresh and stale-request protection.
  - `frontend/src/components/layout/AppShell.tsx`: provider wiring.
  - `frontend/src/components/layout/nav.ts`: Notifications navigation entry and
    page title.
  - `frontend/src/components/layout/Sidebar.tsx`: unread count badge.
  - `frontend/src/components/layout/Topbar.tsx`: notification link with unread
    badge and refresh on route change.
  - `frontend/src/App.tsx`: lazy `/app/notifications` route.
- Profile form behavior remained intact; missing tests were added instead of
  rewriting the working form.

## 4. Tests added / extended

- `backend/tests/test_notifications.py` (new):
  - authentication required on all notification routes
  - eligibility and ineligibility rules
  - pagination and read actions
  - owner isolation (list, unread count, mark-one, mark-all, invalid/foreign ids)
  - idempotent generation and concurrent generation deduplication
  - direct Mongo repository dedup/read/idempotency behavior
  - Firestore backend parity with `FakeFirestoreBackend`
  - compatibility `/api/notifications` mount
- `backend/tests/test_indexes.py`: verifies notification index names, keys,
  uniqueness, and idempotent creation.
- `backend/tests/test_firebase_config.py`: verifies the rejected appliance
  collection-group index is absent, no unnecessary notification composite
  indexes exist, and remaining indexes have valid scopes/fields.
- `frontend/src/pages/__tests__/maintenance.test.tsx`: delete success, refresh,
  and error handling.
- `frontend/src/pages/__tests__/warranties.test.tsx`: list delete success and
  error handling; detail delete and navigation back to the list.
- `frontend/src/pages/__tests__/notifications.test.tsx` (new): unread badges,
  list rendering, mark one read, mark all read, empty state, retryable load
  error, and pagination.
- `frontend/src/pages/__tests__/auth.test.tsx`: Profile form no-op guard,
  password validation, blank/weak validation, successful name + password
  submission with password-field clearing, and backend field/form error display.

## 5. Documentation updates

- `docs/api-contract.md`: added in-app notifications section, eligibility,
  dedup keys, response shapes, and status matrix row.
- `docs/data-model.md`: added notification enums, `notifications` schema,
  indexes, generation semantics, and retention note.
- `docs/firestore-data-model.md`: added notifications subcollection layout,
  `notifications_dedup` unique-key pattern, and Phase 6 index note.
- `docs/KNOWN_ISSUES.md`: updated Phase 6 date, in-app-only/lazy-generation
  limitation, Firestore index/rules non-deployment note, and current bundle
  sizes.
- `docs/phase6-completion-report.md`: this report.

## 6. Verification results

Run locally on 2026-12-24 from the existing repository state:

| Check | Command | Result |
| --- | --- | --- |
| Backend compile | `.\.venv\Scripts\python.exe -m compileall -q app tests` (in `backend`) | Passed |
| Backend full tests | `.\.venv\Scripts\python.exe -m pytest -q` (in `backend`) | **279 passed** |
| Frontend typecheck | `npm run typecheck` (in `frontend`) | Passed |
| Frontend full tests | `npm test -- --run` (in `frontend`) | **117 passed (19 files)** |
| Frontend production build | `npm run build` (in `frontend`) | Passed; no Vite chunk-size warning |

Build output summary: main bundle `425.63 KB` (`131.85 KB` gzip);
`NotificationsPage` lazy chunk `6.06 KB` (`2.41 KB` gzip).

Baseline before Phase 6 was 271 backend tests and 103 frontend tests across 18
files, all passing.

## 7. Known limitations / follow-ups (not Phase 6 blockers)

- In-app notifications only; no email, SMS, or push delivery.
- No background scheduler; reminders are generated only during authenticated
  notification requests.
- Firestore rules/indexes were not deployed or tested against a live Firebase
  project/emulator.
- No data migration, deployment, commit, or push was performed.
- Phase 7 was not started.
