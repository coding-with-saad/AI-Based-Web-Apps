# Phase 4 — Final Verification Record

This record lists the checks that were **actually executed** on the final project state. Every result below comes from a real run against the running Express backend and the local MongoDB database (no mocked responses or invented results).

| Item | Value |
| --- | --- |
| Date | 23 December 2026 |
| Environment | Windows (PowerShell 5.1), Node.js v24.14.0, npm 11.19.1 |
| MongoDB | Local MongoDB service on `127.0.0.1:27017`, database `student_record_management` |
| Frontend | Vite dev server `http://localhost:5173` |
| Backend | Express `http://localhost:5000` (started with `npm start`) |
| Browser used for UI checks | Microsoft Edge (headless, via Chrome DevTools Protocol) |

---

## 1. Database verification

| Check | Result |
| --- | --- |
| MongoDB connection | Connected (`127.0.0.1/student_record_management`) |
| `students` collection exists | Yes |
| Records before Phase 4 | 5 seeded students (preserved, untouched) |
| Seed script run (`npm run seed`) | `5 student(s) added, 5 already existed` → **10 records total** |
| Required fields present on all 10 records | Yes (`missingFields: 0` for `studentName`, `rollNumber`, `email`, `department`, `semester`, `section`, `contactNumber`, `address`) |
| Indexes | `_id_` and `rollNumber_1` (unique: true) |
| Leftover test records after every test run | 0 — database restored to exactly 10 demo records |

Demo records after seeding: `FA22-BCS-001`, `FA22-BCS-002`, `SP23-BSE-014`, `SP23-BSE-015`, `FA21-BEE-009`, `SP24-BCS-021`, `SP24-BSE-008`, `FA23-BIT-011`, `SP22-BBA-030`, `FA24-BME-005` (6 departments, 7 semesters).

---

## 2. Backend automated tests

Command: `cd server && npm test` (Node `node:test`, real Express app + real MongoDB `_test` database dropped afterwards).

Result: **13 tests passed, 0 failed** (`pass 13`, `fail 0`).

Added in Phase 4: the validation test now also checks that a non-numeric `semester` returns `400` with a readable `errors.semester` message (`Semester must be a valid number`) instead of raw Mongoose cast text.

---

## 3. Live API functional, validation and error-handling test

Executed with a Node script against `http://localhost:5000/api` (44 checks):

- **CRUD:** create `201` (normalized roll/email/section), get all `200`, get by id `200`, update supplied fields `200` (other fields preserved), delete `200`, get deleted `404`, delete again `404`.
- **Validation:** duplicate roll `409` (also with different casing), invalid email `400` (`Please provide a valid email address`), empty name / empty roll `400`, missing fields `400` with all 8 field messages, invalid semester `9` / `0` / `'abc'` `400`, invalid roll characters `400`, invalid contact number `400`, update with invalid email / semester / duplicate roll `409` (record unchanged), update with no fields `400`.
- **Invalid requests:** malformed JSON `400`, request body > 10 kb `413`, unknown route JSON `404`, missing search parameters `400`, blank search value `400`, invalid ObjectId `400` (GET/PUT/DELETE), valid-but-missing ObjectId `404` (GET/PUT/DELETE).
- **Search:** by name `ali` (case-insensitive, returns Ali Hassan), by roll `bcs-001` (returns FA22-BCS-001), combined `name` + `rollNumber`, new/updated record searchable, no-match returns `200` with `count: 0`, regex input `.*` escaped and treated as plain text.
- **Final state:** database verified back at 10 demo records with no leftover test data.

Result: **44 passed, 0 failed**.

---

## 4. Postman collection verification

Collection: `docs/postman/Student_Record_Management.postman_collection.json`
Environment: `docs/postman/Student_Record_Management.postman_environment.json`

Postman itself was not installed in this environment. To verify the collection honestly, its requests **and its Postman test scripts** (the `pm.test` blocks) were executed against the running backend using a small Postman-compatible runner, in collection order:

| Folder | Requests | Result |
| --- | --- | --- |
| Students CRUD | Add Student, Get All, Get by ID, Update, Delete, Get Deleted Student (404) | 6 / 6 passed (status codes 201, 200, 200, 200, 200, 404) |
| Search | Search by Name (`name=Ali`), Search by Roll Number (`rollNumber=FA22`) | 2 / 2 passed (200) |
| Validation & Error Handling | Duplicate roll (409), Invalid email (400), Missing required fields (400), Invalid semester (400), Invalid student id (400), Non-existing student (404), Missing search query (400), Unknown route (404) | 8 / 8 passed |

Totals: **16 requests, 35 test assertions, 0 failed.** The demo student created by the collection is deleted by the collection's own Delete request; database verified back at 10 records. The collection generates a unique roll number with `{{$timestamp}}`, so it can be re-run safely.

Capture steps for Postman screenshots: see `docs/SCREENSHOTS.md`.

---

## 5. Frontend UI audit

Executed with a headless browser against the live Vite app (real API + MongoDB). Result: **47 checks, all passed, 0 console errors**.

- **Dashboard:** real totals `10` students / `6` departments / `7` semesters, latest 5 recent records, department overview (6), semester tiles (7); no loading/error after load.
- **Navigation:** root redirects to `/dashboard`; sidebar links (Dashboard, Add Student, View Students) work; unknown route shows the Not Found page inside the dashboard layout.
- **View Students:** 8 rows on page 1 (`Showing 1–8 of 10 students`), page 2 shows 2 rows (`Showing 9–10 of 10 students`), previous/next work; department + semester filters (`Showing 2 of 10 students (filters applied)`); Clear filters restores the list.
- **Search:** `Ali` → Ali Hassan; `FA24-BME-005` → Maryam Javed; no-match term → "No matching students" with no error.
- **Details:** all 8 fields for Ali Hassan, Edit and Back links; invalid id and non-existing id → "Student not found".
- **Update:** pre-filled real values; duplicate roll number on update → backend `409`, readable alert + field error, DB unchanged; Cancel returns to the list.
- **Add:** Reset clears the form; empty submit → 8 required-field errors and no POST; invalid email blocked on client with no POST; valid submit → single `POST`, success alert, record stored in MongoDB, list and dashboard update (`11 / 6 / 8`).
- **Delete:** confirmation dialog names the student and roll number; Cancel keeps the record with no DELETE; confirmed delete → `DELETE` sent, record removed from MongoDB, success alert, row removed after confirmation, list and dashboard revert (`10 / 6 / 7`).
- **Error handling (API blocked):** list shows "Unable to load students" with the friendly "Cannot reach the backend server…" message, no rows and a working **Try again** button; retry recovers.
- **Backend stopped for real (port 5000 closed):** `/dashboard` → "Dashboard unavailable" and `/students` → "Unable to load students", both with the friendly message and retry button; 0 uncaught React exceptions.
- **Responsive:** 1280 px tablet → card layout, 0 horizontal overflow; 390 px mobile → cards, no overflow, menu button opens the sidebar drawer, navigation and Add/Details/Dashboard pages have no overflow; 1440 px desktop → sidebar + table layout restored.
- **Final state:** database verified at exactly 10 demo records after the UI tests.

Additional backend error-handling checks:

| Scenario | Result |
| --- | --- |
| Server started with an unreachable MongoDB URI | Exits with code `1`, prints `Failed to connect to MongoDB: connect ECONNREFUSED ...` and a fix hint |
| MongoDB connection lost while the server is running | `GET /api/students` → `503` `{ "success": false, "message": "Database is currently unavailable. Please try again later." }`; `POST /api/students` → same `503` |
| Backend process stopped while the frontend is open | Friendly error states with retry on Dashboard and View Students (no crash, no fake data) |

---

## 6. Builds, lint and screenshots

| Check | Result |
| --- | --- |
| `cd client && npm run lint` (oxlint) | Passed, 0 warnings |
| `cd client && npm run build` | Passed — 424 modules transformed, production build in `client/dist/` |
| `cd server && npm test` | 13 / 13 passed |
| Frontend screenshots (`docs/screenshots/frontend/`) | 9 real PNGs captured from the running app after the final UI change (dashboard, view students, search, details, update, add, validation errors, duplicate roll error, mobile view) |
| Postman screenshots | Not captured (Postman not installed) — manual steps in `docs/SCREENSHOTS.md` |
| MongoDB screenshots | Not captured (Compass not installed) — manual steps in `docs/SCREENSHOTS.md`; data verified with `mongosh` |

---

## 7. Secrets and repository hygiene

- `server/.env` and `client/.env` are ignored by `.gitignore`; only `.env.example` files are tracked.
- No connection strings, passwords or credentials are hardcoded in source code or documentation.
- `node_modules/` and `client/dist/` are ignored and not committed.
- Only files under `Student Record Management System/` were committed; unrelated files outside the project were left untouched.
- No new dependencies were added in Phase 4.

---

## 8. Git checkpoints

| Checkpoint | Commit | Status |
| --- | --- | --- |
| Phase 4, Checkpoint 1 — audit fixes, Postman collection, docs, demo seed data, screenshots, README | `ab2b9f9` | Pushed to `origin/main` (verified with `git ls-remote`) |
| Phase 4, Checkpoint 2 — final verification record / final QA | recorded in the final report | Pushed to `origin/main` |
