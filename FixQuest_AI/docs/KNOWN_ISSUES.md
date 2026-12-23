# FixQuest AI — Known Issues and Limitations

Last updated: 2026-12-17 (Phase 5). Nothing here is hidden by the UI; each item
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
   access by design, but no emulator rules-unit test has run.
5. **No Python vulnerability scan.** `pip-audit` is not installed; `pip check`
   passes but does not detect known CVEs.
6. **Legacy JWT sessions are memory-only.** A refresh signs out legacy sessions.
   Firebase sessions persist in browser local storage (consider shared devices).
7. **Token-expiry race.** A request racing Firebase token refresh can get one
   `401` and end the session; there is no retry-after-refresh.
8. **HSTS behind a proxy** is only emitted when the request scheme is HTTPS; a
   proxy that does not forward the scheme may suppress it.

## Data / consistency

9. **Conversation exchange is not atomic across collections.** The diagnosis
    and two messages are separate writes; a mid-sequence failure can leave
    partial state.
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
15. **No email/push/SMS reminders.** Maintenance due indicators are in-app only.
16. **No technician booking or pricing.** The directory is informational.
17. **AI requires configuration.** Without a provider key the API returns
    `503 AI_UNAVAILABLE` (hazardous input may still get safety-only guidance).
18. **No public first-admin creation endpoint.** Promotion is a database
    operation for demo/development environments.

## Verification gaps

19. No browser end-to-end suite (no Playwright/Cypress).
20. No real-device viewport matrix; responsiveness reviewed from layout code and
    jsdom tests.
21. No screen-reader testing or automated axe conformance run.
22. No Lighthouse/load/penetration testing.
23. No production deployment or post-deploy smoke test.

## Performance notes

- Main frontend bundle: 422.16 KB (130.84 KB gzip) after route-level code
  splitting; no Vite chunk-size warning.
- Firestore lists use count aggregation and pushed-down pagination where safe;
  Python-side filtering remains for search and soft-delete semantics.
