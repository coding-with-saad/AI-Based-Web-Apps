# FixQuest AI — User Guide

FixQuest AI helps you organize home appliances and get cautious, advisory
troubleshooting guidance. It is **not** an emergency service and does not
replace a qualified technician.

## 1. Creating an account

1. Open the site and choose **Create account**.
2. Enter your full name, email, and a password (at least 8 characters), then
   confirm it.
3. After registration you are signed in automatically.

If your deployment uses Firebase Authentication, password reset is available
from **Forgot password** on the sign-in page. A deployment can also run in a
legacy mode; the page reflects whichever mode is configured.

## 2. Signing in and out

- **Sign in** with your email and password.
- Your session is restored after a page refresh when Firebase Authentication is
  enabled.
- **Sign out** from the account menu in the top-right corner.
- If your session expires, you are returned to sign-in with a clear notice.

## 3. Dashboard

The dashboard summarizes your workspace: appliances, diagnoses, maintenance,
warranties, and quick links to the main sections.

## 4. Appliances

- **Add** an appliance with name, category, and optional brand, model, serial
  number, location, purchase date, and notes.
- **View** the list, filter by category/status, search by name/brand/model, and
  open a detail page.
- **Edit** any field from the detail page.
- **Archive (delete)** an appliance. Archiving retires it; historical diagnoses
  keep their snapshot and stay readable.

You can only see and change your own appliances.

## 5. AI troubleshooting

1. Choose **New diagnosis**.
2. Pick one of your appliances (or just a category).
3. Describe what you notice in plain language (up to 2,000 characters).
4. Read the advisory result:
   - summary
   - possible causes with likelihood labels
   - safe checks you can do without opening panels or touching wiring
   - urgency and safety warnings
   - recommended next steps
   - a clear disclaimer

Guidance is advisory, not a confirmed diagnosis. If the AI service is not
configured or is unavailable, you see an honest error and no result is invented.
For hazardous descriptions, deterministic safety-only guidance may be shown
instead of an AI answer.

### Safety limits

Never open electrical panels, touch exposed wiring, bypass safety devices,
handle refrigerants, or work on gas lines. For smoke, sparks, burning smells,
gas leaks, or electric shock, stop and contact emergency services and a
qualified professional.

## 6. Conversations

- **Conversations** keeps your AI troubleshooting chat sessions.
- Open an existing conversation to read it and continue it.
- Each answer includes structured guidance and a link to the saved diagnosis,
  where you can leave feedback.
- **Delete** a conversation with the confirmation dialog.

Retention: only the **latest 10 conversations** are kept per account. Creating
an 11th permanently deletes the oldest one. Saved diagnosis records are not
deleted by this policy.

## 7. Maintenance

- Create tasks with a title, optional description, category, due date,
  recurrence, and appliance.
- See overdue and upcoming indicators.
- **Complete** a task; recurring tasks schedule the next occurrence.
- **Skip** an occurrence, or **reopen** a skipped/completed task.
- Filter by status and appliance, and edit or delete tasks.

## 8. Warranties

- Add a warranty with provider, optional policy number and coverage summary,
  start/expiry dates, and an appliance.
- Status is derived automatically: active, expiring soon, expired, or not yet
  started.
- Edit or archive warranties from the detail page.

Warranty documents are metadata only; file uploads are not supported.

## 9. Technician directory

Browse and filter technicians by service category and area. Entries marked as
demo/fictional are clearly labelled and are **not** verified real-world service
information. No booking or pricing is offered.

## 10. Feedback

On a saved diagnosis, answer “Was this guidance helpful?”. Feedback is stored
separately and never changes the saved guidance. One submission is allowed per
diagnosis.

## 11. Profile

Update your display name, and change your password. In Firebase mode a password
change requires your current password (reauthentication).

## 12. Data ownership

All appliances, diagnoses, conversations, maintenance tasks, and warranties are
scoped to your account. Other accounts cannot read or modify them; cross-account
requests are rejected as not found.
