# FixQuest AI — Admin Guide

## 1. Who is an administrator

An administrator is a user whose **stored** database role is `admin` **and**
who is not a demo account. The backend re-reads this on every admin request
(`require_admin`); a token claim, localStorage value, or frontend-only check
cannot grant access.

Demo accounts can never administer, even if their stored role is changed to
`admin`. The backend rejects them and the admin promotion path blocks them.

There is no public “create first admin” endpoint. For a local/demo database
only, promote an existing fictional account through the database console:

```javascript
// MongoDB rollback backend, demo/development database only
db.users.updateOne(
  { email: "demo-admin@example.com" },
  { $set: { role: "admin" } },
);
```

In Firestore, set `role: "admin"` on the user document in the Firebase console.
Never promote a real user as a shortcut, and never seed real credentials.

## 2. Admin dashboard

Open **Admin** in the sidebar (visible only to administrators). The page has
tabs:

### Overview / statistics
- Total and active users, admins, appliances, diagnoses, maintenance tasks,
  warranties, technicians (including demo), feedback by review status, and
  audit-log count.
- Counts come from the configured backend through `StatsRepository`.

### Users
- Search by email or name, filter by role/active status.
- Change a user's role or active flag.
- Guardrails: no self-demotion, no removal of the last active admin, and demo
  accounts cannot be promoted to admin.

### Feedback
- Review submitted diagnosis feedback, optionally filtered by status.
- Approve or reject with an optional note. Reviewing feedback never changes the
  saved diagnosis or AI output.

### Technicians
- Create, edit, and archive directory entries.
- Fields include name, business name, service categories, service area, contact
  details, description, and verification status.
- Demo entries must stay clearly labelled as fictional. Do not present them as
  verified real businesses.

### Audit logs
- Read-only administrative actions recorded by the backend (for example user
  and feedback changes, technician management).
- Filter by action.

## 3. Authorization behavior

| Caller | Admin endpoint result |
| --- | --- |
| Anonymous / invalid token | `401` |
| Authenticated normal user | `403` |
| Demo account (even with `role=admin`) | `403` |
| Real administrator | Allowed |

Cross-account resource requests return `404`, so admins should use the admin
listing endpoints rather than guessing user-owned ids.

## 4. Operational notes

- Admin statistics and lists are paginated; large deployments should use the
  provided filters instead of scanning.
- Changes are audited with actor id, role, action, target, and timestamp.
- If an admin action appears to succeed but a list is stale, refresh the tab;
  the UI does not fake success when the API fails.
- Admin credentials are ordinary Firebase/legacy accounts with a stored admin
  role; there are no separate admin secrets.

## 5. Demo restrictions

- Demo technicians are fictional and flagged `is_demo=true` with a notice.
- Demo users can use the normal app (including the 10-conversation retention
  cap) but cannot enter the admin area.
- Seeded demo credentials, if any, belong to the deployment operator and must
  never be presented as real people.
