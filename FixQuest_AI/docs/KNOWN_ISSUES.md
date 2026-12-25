# FixQuest AI - Known Issues and Limitations

Last updated: 2026-12-25 (Phase 8 — Testing & Security). Nothing here is hidden by the UI; each item
is either documented behavior or an unresolved limitation.

## Security / infrastructure

1. **Rate limiting is per process.** Auth (10/min), AI (30/min), and general
   (120/min) limits are enforced inside one Render instance. Multiple instances
   need a shared store (e.g. Redis) or proxy-level limiting.
2. **Trusted proxy configuration.** `TRUST_PROXY_HEADERS=false` by default. Set
   it to `true` only behind a proxy that overwrites `X-Forwarded-For`, otherwise
   the client address is the socket peer.
3. **No live Firebase verification.** No Firebase project or emulator was
   available, so Firebase Auth and Firestore have not been smoke-tested against
   Google services.
4. **Firestore rules were not executed.** `firestore.rules` denies all client
   access by design; Phase 8 added a local static test that every `allow`
   statement is deny-only, but no emulator rules-unit test has run.
5. **No Python vulnerability scan.** `pip-audit` is not installed; `pip check`
   passes but does not detect known CVEs.
6. **Legacy JWT sessions are memory-only.** A refresh signs out legacy sessions.
   Firebase sessions persist in browser local storage (consider shared devices).
7. **Token-expiry race.** A request racing Firebase token refresh can get one
   `401` and end the session; there is no retry-after-refresh.
8. **HSTS behind a proxy** is only emitted when the request scheme is HTTPS; a
   proxy that does not forward the scheme may suppress it.

## Data / consistency

9. **Conversation exchange spans collections.** The two messages are written
    atomically (MongoDB single update; Firestore transaction) and a failed
    append deletes the newly created diagnosis as compensation, but there is
    no distributed transaction across `diagnoses`, `conversations`, and the AI
    provider call. In a process crash between diagnosis creation and the
    compensating delete, an orphan diagnosis with no conversation turn can
    remain. Legacy conversations retain at most the latest 10.
10. **MongoDB remains the default backend** (`DATA_BACKEND=mongodb`) and legacy
    auth remains the default (`AUTH_MODE=legacy`) until the production cutover.
    The target architecture requires `firestore` plus `dual`/`firebase`.
11. **No real-data migration has been run.** The migration tool is tested
    against fakes only; a staging dry run and parity review are pending.
12. **Conversation title/category are fixed at creation.** Only the latest 10
    conversations are reachable by design.
13. **AI conversation context is bounded** to the last 6 messages / 1,200
    characters, so very old context is not sent to the model.

## Features / product

14. **Warranty documents are metadata only.** No uploads or secure file storage.
15. **No email, SMS, or push delivery; no background scheduler.**
    Notifications are in-app only. Reminder generation is triggered lazily by
    `GET /api/v1/notifications` and explicit `POST /api/v1/notifications/generate`
    and is claimed at most once per owner per UTC day (read-only
    `unread-count` never generates). New eligible records added after a
    successful daily generation are not scanned until the next UTC day, so a
    new reminder may appear later than its eligibility window if no request
    happens on that day. Existing notifications remain after the source task or
    warranty is soft-deleted.
16. **Search differs by backend.** MongoDB search is escaped case-insensitive
    substring matching; Firestore search uses stored lowercase whole-word
    `search_tokens` with `array_contains`, so prefix/substring queries may not
    match, at most 8 query tokens are used, and legacy Firestore documents
    created before Phase 7 (or written externally) without `search_tokens` are
    not found until backfilled. External full-text search/ranking is out of
    scope.
17. **No technician booking or pricing.** The directory is informational.
18. **AI requires configuration.** Without a provider key the API returns
    `503 AI_UNAVAILABLE` (hazardous input may still get safety-only guidance).
19. **No public first-admin creation endpoint.** Promotion is a database
    operation for demo/development environments. No analytics charts, AI
    streaming, conversation rename/regenerate, advanced sort controls, or
    external search were added in Phase 7.

## Verification gaps

20. No browser end-to-end suite (no Playwright/Cypress).
21. No real-device viewport matrix; responsiveness reviewed from layout code and
    jsdom tests.
22. No screen-reader testing or automated axe conformance run.
23. No Lighthouse/load/penetration testing.
24. No production deployment or post-deploy smoke test.
25. Firestore index/rules deployment was not performed in Phase 6 or Phase 8.
    The rejected single-field `appliances/status/COLLECTION_GROUP` entry was
    removed from `firestore.indexes.json` and local config tests pass; no
    notification composite indexes are required because notification queries are
    single-field within each owner subcollection. Phase 8 also added static
    checks for `firebase.json`, the rules/index file paths, and deny-all rules.

## Performance notes

- Main frontend bundle (Phase 8 build): 425.91 KB (131.94 KB gzip) after
  route-level code splitting; no Vite chunk-size warning. The Maintenance page
  remains the largest lazy route chunk (21.09 KB / 6.54 KB gzip).
- MongoDB search uses escaped regex inside owner-scoped queries; Firestore
  search uses indexed `search_tokens` `array_contains` filters. Firestore
  lists still use count aggregation and pushed-down pagination; Python-side
  soft-delete filtering remains where a `deleted_at` marker is not indexed as an
  equality filter.
