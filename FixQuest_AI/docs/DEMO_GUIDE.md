# FixQuest AI — University Demonstration Guide

This is a practical script for demonstrating the **implemented** application.
Distinguish clearly between what runs locally without external services and what
needs Firebase / AI credentials.

## 1. Project introduction

FixQuest AI is a home-appliance care assistant: inventory, AI-assisted
troubleshooting, conversations, maintenance planning, warranty tracking, a
technician directory, and an admin dashboard.

## 2. Problem statement and solution

- **Problem:** appliance issues are hard to describe, maintenance is forgotten,
  warranty dates are missed, and generic AI advice can be unsafe.
- **Solution:** structured records, safety-screened advisory guidance with
  urgency and next steps, recurring maintenance, warranty status, and strict
  per-account isolation.

## 3. System architecture

Show `docs/SYSTEM_ARCHITECTURE.md`:

```
React 19 (Vercel) → FastAPI (Render) → Firestore (Admin SDK)
                        ├── Firebase Authentication
                        └── AI provider (server-side key)
```

Emphasize: the browser never talks to Firestore directly; FastAPI enforces
authorization.

## 4. Firebase Authentication and Firestore

- Firebase Authentication manages credentials; FastAPI verifies ID tokens with
  the Admin SDK.
- Firestore stores owner-scoped records under `users/{uid}/...` and shared data
  at the top level.
- `auth_identities/{uid}` maps Firebase users to stable legacy user ids.
- Rules deny all direct client access.
- Demo accounts can never be admins.

## 5. AI troubleshooting workflow

1. New diagnosis → choose appliance/category → describe symptoms.
2. Show the result: summary, possible causes with likelihood, safe checks,
   urgency, warnings, next steps, disclaimer.
3. Point out the safety screening and that an unavailable provider yields an
   honest error, never an invented answer.
4. For a hazardous phrase (e.g. “I smell gas”), show the deterministic
   safety-only escalation.

## 6. Appliance management

Create an appliance, search/filter the list, open details, edit it, and archive
it. Then log in as a second account and show the record is invisible (`404` if
the id is used directly).

## 7. Maintenance and warranty

- Create a recurring task, complete it, and show the next occurrence.
- Skip and reopen it.
- Create a warranty expiring in 10 days and show `expiring_soon`.

## 8. Technician directory

Browse/search entries. Point out demo/fictional labels and the absence of
booking or pricing claims.

## 9. Admin dashboard

Promote a fictional demo account in the database beforehand (see
`docs/ADMIN_GUIDE.md`). Show stats, users, feedback review, technician
management, and audit logs. Then show a normal user receives `403` and a demo
account cannot enter even with `role=admin`.

## 10. Security and data isolation

- Two accounts, cross-account requests return `404`.
- Admin checks happen on the backend.
- Rate limits and security headers are enabled.
- No secrets in the frontend bundle.

## 11. Testing and limitations

Report the real numbers from `docs/FINAL_TEST_REPORT.md`:

- Backend **257 passed**
- Frontend **97 passed** (18 files), typecheck clean, production build succeeds
- `npm audit --omit=dev`: 0 vulnerabilities
- Not tested without external setup: live Firebase/Firestore, real browser E2E,
  device matrix, screen reader, load/pen tests.

## Recommended 10-minute sequence

1. Landing page → register a fictional account.
2. Dashboard tour.
3. Add an appliance → search → edit.
4. Run a normal diagnosis → show structured guidance.
5. Run a hazardous diagnosis → show safety escalation.
6. Open Conversations → send a follow-up → show structured reply → delete.
7. Maintenance: create recurring → complete → show next occurrence → skip/reopen.
8. Warranty: create expiring-soon → show status.
9. Technician directory → demo labels.
10. Admin account: stats → feedback review → audit logs.
11. Second account: show isolation and `403` admin denial.
12. Close with test results and known limitations.

## What needs external configuration

| Feature | Requires |
| --- | --- |
| Firebase login/registration | Firebase project + Email/Password + web config |
| Firestore persistence | Firebase credentials + `DATA_BACKEND=firestore` |
| Live AI answers | AI provider key/model/base URL |
| Session restore after refresh | Firebase web config |
| Deployed demo | Render + Vercel deployment |

Without those, the app still runs locally with the legacy/Mongo defaults and
AI-unavailable behavior, and the test suite demonstrates the Firestore paths.
