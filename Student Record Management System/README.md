# Student Record Management System

A full-stack university lab assignment built with **React.js + Vite**, **Bootstrap**, **JavaScript (ES6+)**, **Node.js**, **Express.js**, **MongoDB**, and **Mongoose**.

> **Status:** All phases are complete — **Part 1** (project foundation, database model, REST API), **Part 2** (complete React admin dashboard UI), **Part 3** (frontend ↔ backend integration) and **Part 4** (final audit, testing, Postman collection, documentation, 10-record demo database and screenshots). The React frontend reads and writes real student records in MongoDB through the Express API — there are no fake records, hardcoded statistics or fake success messages.

---

## 1. Project Title

**Student Record Management System — Full-Stack University Assignment (React + Express + MongoDB)**

---

## 2. Project Introduction

The Student Record Management System is a web application for a university administrator to manage student records stored in MongoDB. It provides a React admin dashboard (Dashboard, Add Student, View Students, Update Student, Student Details) backed by a REST API built with Express.js and Mongoose.

Every page talks to the live backend: records are created, listed, searched, viewed, updated and deleted through HTTP APIs, and the dashboard statistics are calculated from the real records returned by the API. Validation is enforced on both sides — in the React form (mirroring the schema rules) and by Mongoose/MongoDB (including a unique index on the roll number). Errors such as duplicate roll numbers, invalid input, missing records, invalid ids, an unavailable backend or an unavailable database are shown as clear, readable messages.

---

## 3. Project Objectives

- Build a clean full-stack project with separate `client/` (React + Vite) and `server/` (Express + MongoDB) folders.
- Design a validated `Student` Mongoose model (eight required fields + timestamps + unique roll number).
- Implement RESTful CRUD and search endpoints with proper HTTP status codes and a central error handler.
- Build a responsive, professional admin dashboard UI with reusable components.
- Connect every page to the real API (Axios) with loading, empty, error and retry states and no fake data.
- Protect against double submissions and remove records only after the backend confirms deletion.
- Test the API with integration tests against a real MongoDB test database and with a Postman collection.
- Prepare a 10-record fictional demonstration database, complete documentation and real screenshots for submission.

---

## 4. Features

### Backend & database (Part 1)

- Clean separation of frontend (`client/`) and backend (`server/`).
- Express REST API with CORS, JSON body parsing (10 kb limit) and consistent JSON responses.
- MongoDB connection through Mongoose using environment variables (`dotenv`); the connection string is never hardcoded.
- `Student` model with validation rules, trimming, normalization, timestamps and a **unique index** on `rollNumber`.
- Six API operations: create, list, get one, update, delete, and search (by `name` and/or `rollNumber`).
- Central error handling for validation errors, duplicate roll numbers, invalid ObjectIds, malformed JSON, oversized bodies and database failures.
- 13 integration tests (`node:test`) against a real MongoDB test database.
- Idempotent seed script with **10 fictional sample students**; never overwrites or deletes existing data.

### React frontend (Part 2)

- **Admin dashboard layout**: navy sidebar (Dashboard, Add Student, View Students), top bar with app name/logo, page title, current date and admin profile, content area and footer. Responsive off-canvas sidebar on tablet/mobile.
- **Dashboard** (`/dashboard`): stat cards (Total Students, Departments, Semesters), Recent Student Records, Department Overview and Semester Overview — every number is calculated from the shared student state, with proper empty states.
- **Add Student** (`/students/add`): controlled form with all 8 fields, validation, inline errors, Reset and Add Student buttons.
- **View Students** (`/students`): backend search by name or roll number, department and semester filters, Clear filters, result count, pagination (8 per page), loading/error/empty states, "no matching students" state, desktop table (8 columns with View/Edit/Delete actions) and a card list on smaller screens, plus a delete confirmation dialog.
- **Update Student** (`/students/:id/edit`): pre-filled form for an existing student, validation, Cancel and Update Student buttons; "Student not found" state for missing/invalid ids.
- **Student Details** (`/students/:id`): profile card and all 8 fields plus created/updated timestamps, Edit shortcut and back navigation; "Student not found" state.
- **Not Found** page for unknown routes, rendered inside the dashboard layout.
- Consistent navy/white/blue theme, Inter typography, rounded cards, subtle hover effects, accessible labels/ARIA attributes and reduced-motion support.

### Frontend ↔ backend integration (Part 3)

- **Shared API state**: `StudentsProvider` loads real records with `GET /api/students` on startup (loading/error/empty states) and exposes CRUD actions used by every page, so the dashboard, table and details always show the same live data.
- **Add Student**: `POST /api/students` saves the record in MongoDB; a success alert names the saved student and links to the list; the form resets for the next entry; duplicate roll numbers (409) and server validation errors are shown next to the matching field.
- **Backend search**: typing in the View Students search box calls `GET /api/students/search?name=...&rollNumber=...` (debounced 350 ms, spinner in the search box, stale-response protection, error + retry). Department/semester filters and pagination are applied to those results.
- **Update Student**: loads the student from `GET /api/students/:id` (works on direct URLs and refresh), pre-fills the form, saves with `PUT /api/students/:id`, shows a success alert, refreshes the form with server-normalized values and updates the list and dashboard immediately.
- **Delete Student**: confirmation dialog → `DELETE /api/students/:id`. The row is removed from the table, search results and dashboard **only after** the backend confirms; the dialog shows a "Deleting..." state and prevents double requests; failures show an error notice and keep the record (a 404 refreshes the list from the server).
- **Student Details**: fetches the full record from the backend by id with loading, error + retry, and "Student not found" states for invalid ids (400) and missing records (404).
- **Validation & errors**: client-side rules mirror the backend schema; backend 400/409/404/503/network errors are converted into readable messages (`services/api.js`), and duplicate roll numbers are highlighted on the roll-number field.
- **UX**: submit/confirm buttons are disabled while requests are running (double-submit guarded), success alerts are dismissible, and every page keeps the responsive layout.

### Final audit, testing & docs (Part 4)

- Postman collection (16 requests, 35 tests) + environment file covering all six endpoints plus validation and error scenarios.
- 10 fictional demonstration records seeded into MongoDB (existing records preserved).
- Real frontend screenshots captured from the running app (`docs/screenshots/frontend/`).
- Complete documentation: `README.md`, `docs/API_DOCUMENTATION.md`, `docs/DATABASE_SETUP.md`, `docs/SCREENSHOTS.md`.

> **Data source:** there are no fake records, hardcoded statistics or simulated success messages. `students` in `StudentsProvider` only ever contains documents returned by the Express API from MongoDB; when the API is unreachable the pages show an error state with a retry button.

---

## 5. Technologies Used

| Layer | Technology |
| --- | --- |
| Frontend | React 19 (functional components + hooks), Vite 8, React Router 7, React Bootstrap 2 / Bootstrap 5.3, Bootstrap Icons, Axios, oxlint |
| Backend | Node.js (18+, developed on 24), Express 5, Mongoose 9, dotenv, cors, `node:test` + `node:assert` |
| Database | MongoDB (local Community Server on `127.0.0.1:27017` or MongoDB Atlas) |
| API testing | Postman collection + environment (also verified with `curl`, Node scripts and headless browser tests) |
| Tooling | Git / GitHub, npm, Windows PowerShell 5.1 |

No unnecessary libraries were added; the frontend uses only the packages listed in `client/package.json` and the backend only those in `server/package.json`.

---

## 6. Project Architecture

```text
┌──────────────────────────────┐        HTTP / JSON (Axios)        ┌─────────────────────────────┐        Mongoose        ┌──────────────┐
│  React + Vite frontend       │ ───────────────────────────────▶ │  Express.js REST API        │ ───────────────────▶ │   MongoDB    │
│  client/ (port 5173)         │ ◀─────────────────────────────── │  server/ (port 5000)        │ ◀─────────────────── │  students    │
│  React Router + Bootstrap UI │         { success, data }        │  routes → controllers →     │    documents /       │  collection  │
│  StudentsProvider (state)    │                                  │  Mongoose model + errors    │    validation        │  unique index│
└──────────────────────────────┘                                  └─────────────────────────────┘                      └──────────────┘
```

### Request flow through the backend

```text
HTTP request
  → server.js (loads server/.env, connects to MongoDB, starts Express)
  → app.js (CORS, express.json, mounts /api/students)
  → routes/studentRoutes.js (maps URL + HTTP method to a controller)
  → middleware/validateObjectId.js (checks :id on /:id routes)
  → controllers/studentController.js (async/await + try/catch, Mongoose queries)
  → models/Student.js (schema validation, unique rollNumber index)
  → MongoDB
  ← JSON response
  → middleware/errorMiddleware.js (converts thrown errors into safe JSON)
```

Key implementation notes:

- Controllers catch errors and pass them to Express with `next(error)`; the central error handler converts Mongoose validation errors, duplicate key errors (`error.code === 11000`), cast errors, malformed JSON, oversized bodies, database connection errors and unexpected errors into proper HTTP status codes without leaking stack traces.
- `GET /api/students/search` is declared **before** `GET /api/students/:id`; otherwise Express would treat the word `search` as an `:id`.
- `rollNumber` is uppercased and `email` is lowercased by Mongoose setters, so `fa22-bcs-001` and `FA22-BCS-001` are the same roll number and cannot both exist.
- CORS is enabled for development so the Vite frontend on a different origin/port can call the API.

---

## 7. Folder Structure

```text
Student Record Management System/
├── client/                              # React + Vite frontend
│   ├── public/
│   │   └── favicon.svg
│   ├── src/
│   │   ├── components/
│   │   │   ├── ConfirmDialog.jsx        # Delete confirmation modal (React Bootstrap Modal)
│   │   │   ├── EmptyState.jsx           # Reusable empty / not-found block
│   │   │   ├── ErrorState.jsx           # Reusable error block with retry button
│   │   │   ├── FormField.jsx            # Reusable labelled input/select/textarea + error
│   │   │   ├── LoadingState.jsx         # Reusable spinner block
│   │   │   ├── NoticeAlert.jsx          # Dismissible success / error / info alert
│   │   │   ├── PageHeader.jsx           # Page title, subtitle, back link, actions
│   │   │   ├── Pagination.jsx           # Result count + page buttons
│   │   │   ├── SectionCard.jsx          # Rounded card with header/icon
│   │   │   ├── Sidebar.jsx              # Navy navigation sidebar
│   │   │   ├── StatCard.jsx             # Dashboard statistic card
│   │   │   ├── StudentFilters.jsx       # Search + department + semester filters
│   │   │   ├── StudentForm.jsx          # Controlled 8-field form (add + edit modes)
│   │   │   ├── StudentNotFound.jsx      # Graceful "Student not found" state
│   │   │   ├── StudentTable.jsx         # Desktop table + mobile/tablet cards
│   │   │   └── Topbar.jsx               # App name, page title, date, admin profile
│   │   ├── context/
│   │   │   ├── studentsContext.js       # React context object
│   │   │   └── StudentsProvider.jsx     # Loads students from the API + CRUD/search actions
│   │   ├── hooks/
│   │   │   ├── usePagination.js         # Client-side pagination helper
│   │   │   └── useStudents.js           # Reads the shared student state + actions
│   │   ├── layouts/
│   │   │   └── DashboardLayout.jsx      # Sidebar + topbar + <Outlet /> + footer
│   │   ├── pages/
│   │   │   ├── AddStudent.jsx           # /students/add
│   │   │   ├── Dashboard.jsx            # /dashboard
│   │   │   ├── EditStudent.jsx          # /students/:id/edit
│   │   │   ├── NotFound.jsx             # * (404)
│   │   │   ├── StudentDetails.jsx       # /students/:id
│   │   │   └── ViewStudents.jsx         # /students
│   │   ├── services/
│   │   │   ├── api.js                   # Axios instance (API base URL) + API error helpers
│   │   │   └── studentService.js        # Axios calls for all six student endpoints
│   │   ├── utils/
│   │   │   ├── constants.js             # Departments, semesters, sections, page size, debounce
│   │   │   ├── formatters.js            # Date/time and initials formatting
│   │   │   ├── pageTitles.js            # Route → topbar title mapping
│   │   │   └── validators.js            # Field/form validation + value normalisation
│   │   ├── App.jsx                      # Route definitions
│   │   ├── index.css                    # Navy/white theme and responsive styles
│   │   └── main.jsx                     # Entry point (Bootstrap, Router, Provider)
│   ├── .env.example                     # VITE_API_BASE_URL
│   ├── .gitignore
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── server/                              # Node.js + Express + MongoDB backend
│   ├── config/
│   │   └── db.js                        # Mongoose connection
│   ├── controllers/
│   │   └── studentController.js         # API logic (async/await + try/catch)
│   ├── middleware/
│   │   ├── errorMiddleware.js           # 404 handler + central error handler
│   │   └── validateObjectId.js          # Rejects invalid MongoDB ObjectIds
│   ├── models/
│   │   └── Student.js                   # Mongoose schema with validation
│   ├── routes/
│   │   └── studentRoutes.js             # /api/students routes
│   ├── scripts/
│   │   └── seedStudents.js              # Inserts 10 demo students (idempotent, non-destructive)
│   ├── tests/
│   │   └── students.test.js             # Integration tests against MongoDB
│   ├── .env.example                     # PORT, MONGODB_URI
│   ├── app.js                           # Express app (middleware + routes)
│   ├── server.js                        # Loads env, connects DB, starts server
│   └── package.json
├── docs/                                # Documentation and submission assets
│   ├── API_DOCUMENTATION.md             # Endpoint reference, errors, validation rules
│   ├── DATABASE_SETUP.md                # MongoDB setup, schema, seed & verification queries
│   ├── FINAL_VERIFICATION.md            # Phase 4 verification record (actual test results)
│   ├── SCREENSHOTS.md                   # Captured screenshot index + Postman/MongoDB checklists
│   ├── postman/
│   │   ├── Student_Record_Management.postman_collection.json
│   │   └── Student_Record_Management.postman_environment.json
│   └── screenshots/
│       └── frontend/                    # 9 real screenshots captured from the running app
├── .gitignore                           # Ignores node_modules, .env, dist, logs
└── README.md
```

> `server/.env`, `client/.env`, `node_modules/`, `client/dist/` and other generated files are not committed.

---

## 8. Frontend Setup

Requirements: **Node.js 18 or newer** (developed on Node 24, npm 11) and npm.

```bash
cd client
npm install
```

Optional configuration — copy `.env.example` to `.env` if the backend is not at the default URL:

```env
VITE_API_BASE_URL=http://localhost:5000/api
```

Frontend scripts:

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server at <http://localhost:5173> |
| `npm run build` | Create a production build in `client/dist/` |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run oxlint |

---

## 9. Backend Setup

Requirements: **Node.js 18 or newer** and a running **MongoDB** instance (local or Atlas).

```bash
cd server
npm install
```

Copy `.env.example` to `.env` and set a real `MONGODB_URI` (see section 11 and `docs/DATABASE_SETUP.md`):

```powershell
Copy-Item .env.example .env
```

Backend scripts:

| Command | Description |
| --- | --- |
| `npm start` | Start the server with Node.js (`node server.js`) |
| `npm run dev` | Start with `node --watch` (auto-restart on file changes) |
| `npm run seed` | Insert the 10 sample students (safe to run multiple times; no duplicates, existing data untouched) |
| `npm test` | Run the 13 integration tests against the MongoDB test database |

> Use `npm start` when running demonstrations or automated tests; `--watch` can restart the server mid-request on Windows. `npm test` uses a **separate database** derived from `MONGODB_URI` (database name + `_test`), or `MONGODB_URI_TEST` if set, and drops it when finished, so development data is never modified.

---

## 10. MongoDB Configuration

MongoDB is the only data store; there is no in-memory fallback or fake storage.

- **Database:** `student_record_management`
- **Collection:** `students`
- **Demo data:** 10 fictional students (see `docs/DATABASE_SETUP.md`) inserted by `npm run seed`.
- **Unique roll number:** the `rollNumber` field has `unique: true`, creating the MongoDB index `rollNumber_1`; duplicates are rejected by the database (`409`).
- **Test database:** `student_record_management_test` (used only by `npm test`, dropped afterwards).

### Local MongoDB on Windows

1. Install **MongoDB Community Server** (includes `mongod` and `mongosh`).
2. Make sure the Windows service is running:
   ```powershell
   Get-Service -Name MongoDB
   Start-Service -Name MongoDB   # if stopped (run PowerShell as Administrator)
   ```
3. Test the connection:
   ```powershell
   mongosh --eval "db.runCommand({ ping: 1 })"   # expect { ok: 1 }
   ```
4. Use `MONGODB_URI=mongodb://127.0.0.1:27017/student_record_management` in `server/.env`.

The database and collection are created automatically on first write.

### MongoDB Atlas (cloud)

1. Create a free cluster at <https://www.mongodb.com/cloud/atlas>.
2. Under **Database Access**, create a user with read/write access.
3. Under **Network Access**, add your IP address (or `0.0.0.0/0` for temporary testing).
4. Click **Connect → Drivers**, copy the connection string and add the database name, e.g. `...mongodb.net/student_record_management?retryWrites=true&w=majority`.
5. Put that string in `server/.env` as `MONGODB_URI`.

### If MongoDB is unavailable

- On startup the server prints `Failed to connect to MongoDB: ...` with a fix hint and exits with code `1`.
- If the database goes down while the server is running, the API responds with **503** and `Database is currently unavailable. Please try again later.`, and the frontend shows a friendly error with a retry button.
- Checklist: Is the MongoDB service/cluster running? Does `server/.env` exist with a real `MONGODB_URI`? For Atlas: is your IP whitelisted and the password correct? Is port `27017` free?

Full details, schema and verification queries: [`docs/DATABASE_SETUP.md`](docs/DATABASE_SETUP.md).

---

## 11. Environment Variables

### Backend — `server/.env` (never committed; copy from `server/.env.example`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `5000` | Port the Express server listens on |
| `MONGODB_URI` | **Yes** | — | MongoDB connection string (local or Atlas) |
| `NODE_ENV` | No | development | Standard Node environment flag |
| `MONGODB_URI_TEST` | No | `<db>_test` | Optional explicit database for `npm test` |

```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/student_record_management
```

### Frontend — `client/.env` (optional; copy from `client/.env.example`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | No | `http://localhost:5000/api` | Base URL of the Express API |

```env
VITE_API_BASE_URL=http://localhost:5000/api
```

> **Never commit `server/.env` or `client/.env`.** They are ignored by `.gitignore`; only the `.env.example` files are tracked. No connection string or password is hardcoded in source code.

---

## 12. How to Run the Project

Open **three terminals** (or start MongoDB as a Windows service):

```bash
# Terminal 1 — make sure MongoDB is running (Windows service example)
Get-Service -Name MongoDB

# Terminal 2 — backend
cd server
npm install            # first time only
npm run seed           # once: inserts up to 10 demo students without touching existing data
npm start              # http://localhost:5000

# Terminal 3 — frontend
cd client
npm install            # first time only
npm run dev            # http://localhost:5173
```

Open <http://localhost:5173> — the root URL redirects to `/dashboard`.

Expected backend startup output:

```text
MongoDB connected: 127.0.0.1/student_record_management
Server running on http://localhost:5000
API base URL: http://localhost:5000/api/students
```

Stop the servers with `Ctrl+C` in each terminal. For production frontend builds: `cd client && npm run build` then `npm run preview` (or serve `client/dist/`).

---

## 13. API Endpoints and Descriptions

**Base URL:** `http://localhost:5000/api`

All responses are JSON. Successful responses include `success: true`; error responses include `success: false` and a `message`.

| # | Method | Endpoint | Purpose | Success |
| --- | --- | --- | --- | --- |
| 1 | `POST` | `/api/students` | Add a student (all 8 fields required) | `201 Created` |
| 2 | `GET` | `/api/students` | List all students (newest first) | `200 OK` |
| 3 | `GET` | `/api/students/:id` | Get one student by MongoDB ObjectId | `200 OK` |
| 4 | `PUT` | `/api/students/:id` | Update a student (only supplied fields; unknown fields ignored) | `200 OK` |
| 5 | `DELETE` | `/api/students/:id` | Delete a student | `200 OK` |
| 6 | `GET` | `/api/students/search?name=Ali` | Search by name (case-insensitive partial match) | `200 OK` |
| 7 | `GET` | `/api/students/search?rollNumber=FA22` | Search by roll number (case-insensitive partial match) | `200 OK` |

Search notes:

- The roll-number query parameter is **`rollNumber`**.
- `name` and `rollNumber` can be combined (records must match both); at least one is required.
- Regex special characters are escaped and matched as plain text.
- No matches returns `200 OK` with `{ "success": true, "count": 0, "data": [] }`.
- Neither parameter given → `400 Bad Request`.

Response shapes:

```json
// POST 201
{ "success": true, "message": "Student created successfully", "data": { "_id": "...", "studentName": "...", "...": "...", "createdAt": "...", "updatedAt": "..." } }

// GET all 200
{ "success": true, "count": 10, "data": [ /* student objects */ ] }

// GET one 200
{ "success": true, "data": { /* student object */ } }

// PUT 200
{ "success": true, "message": "Student updated successfully", "data": { /* updated student */ } }

// DELETE 200
{ "success": true, "message": "Student deleted successfully", "data": { /* deleted student */ } }

// GET search 200
{ "success": true, "count": 1, "data": [ /* matches */ ] }
```

### Error responses

| Status | When | Example message |
| --- | --- | --- |
| `400` | Validation failed | `Validation failed` + `errors` per field |
| `400` | Invalid ObjectId in `:id` | `Invalid id: "abc" is not a valid MongoDB ObjectId` |
| `400` | Malformed JSON body | `Invalid JSON in request body` |
| `400` | Update with no editable fields | `No valid fields were provided to update` |
| `400` | Search without parameters | `Please provide a "name" or "rollNumber" query parameter` |
| `404` | Student not found / unknown route | `Student not found` / `The requested route was not found` |
| `409` | Duplicate roll number (MongoDB error code `11000`) | `A student with this rollNumber already exists` + `errors.rollNumber` |
| `413` | Request body larger than 10 kb | `Request body is too large` |
| `503` | Database unavailable | `Database is currently unavailable. Please try again later.` |
| `500` | Unexpected error | `Internal server error` (real error logged only on the server) |

Full endpoint reference with request/response examples: [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md).

---

## 14. Example API Request Bodies

**Create a student — `POST /api/students`**

```json
{
  "studentName": "Demo Postman Student",
  "rollNumber": "SP25-CS-101",
  "email": "demo.postman@example.com",
  "department": "Computer Science",
  "semester": 4,
  "section": "A",
  "contactNumber": "0300-1112233",
  "address": "House 10, Street 2, Islamabad"
}
```

**Update a student — `PUT /api/students/:id`** (any subset of the eight fields)

```json
{
  "studentName": "Demo Postman Student (Updated)",
  "email": "demo.updated@example.com",
  "semester": 6,
  "section": "B",
  "address": "Updated Address, Lahore"
}
```

**Validation failure example — duplicate roll number (`409`)**

```json
{
  "studentName": "Duplicate Roll Student",
  "rollNumber": "FA22-BCS-001",
  "email": "duplicate.roll@example.com",
  "department": "Computer Science",
  "semester": 2,
  "section": "A",
  "contactNumber": "0300-2223344",
  "address": "House 1, Test Street, Islamabad"
}
```

Response:

```json
{
  "success": false,
  "message": "A student with this rollNumber already exists",
  "errors": { "rollNumber": "This rollNumber is already in use" }
}
```

**Invalid email (`400`)**

```json
{
  "studentName": "Invalid Email Student",
  "rollNumber": "SP25-CS-INVALID-EMAIL",
  "email": "not-an-email",
  "department": "Computer Science",
  "semester": 2,
  "section": "A",
  "contactNumber": "0300-3334455",
  "address": "House 2, Test Street, Islamabad"
}
```

**Missing required fields (`400`)** — `{ "studentName": "" }` returns per-field messages for all eight required fields.

**Invalid semester (`400`)** — the same valid body with `"semester": 9` returns `errors.semester: "Semester must be between 1 and 8"`.

**Quick curl examples**

```bash
curl -X POST http://localhost:5000/api/students -H "Content-Type: application/json" -d "{\"studentName\":\"Ali Hassan\",\"rollNumber\":\"FA22-BCS-001\",\"email\":\"ali.hassan@example.com\",\"department\":\"Computer Science\",\"semester\":5,\"section\":\"A\",\"contactNumber\":\"0300-1234567\",\"address\":\"House 12, Islamabad\"}"
curl http://localhost:5000/api/students
curl "http://localhost:5000/api/students/search?name=Ali"
curl "http://localhost:5000/api/students/search?rollNumber=FA22"
```

---

## 15. Validation Rules

The client (`client/src/utils/validators.js`) mirrors the backend schema (`server/models/Student.js`). A field is validated on blur, again while typing once it has been touched, and all fields are validated on submit; focus moves to the first invalid field. Server-side validation always runs as well.

| Field | Rule |
| --- | --- |
| `studentName` | Required, trimmed, 2–100 characters |
| `rollNumber` | Required, trimmed, uppercased, 3–30 characters, letters/numbers/hyphens only (e.g. `FA22-BCS-001`), **unique** (enforced by the MongoDB index) |
| `email` | Required, trimmed, lowercased, valid email format, max 254 characters |
| `department` | Required, trimmed, 2–100 characters |
| `semester` | Required, whole number from 1 to 8 |
| `section` | Required, trimmed, uppercased, max 10 characters |
| `contactNumber` | Required, trimmed, 7–20 characters: digits, spaces, `-`, `(`, `)`, optional leading `+` |
| `address` | Required, trimmed, 3–300 characters |

Backend validation errors (400) are shown under the matching field; duplicate roll numbers (409) are converted to readable messages by `getApiError` and highlighted on the roll-number field. Invalid or non-existing student ids show the "Student not found" state; API/network failures show an error message with a retry button.

---

## 16. Postman Testing Instructions

Files:

- Collection: `docs/postman/Student_Record_Management.postman_collection.json`
- Environment: `docs/postman/Student_Record_Management.postman_environment.json`

Steps:

1. Start the backend: `cd server && npm start`.
2. Open Postman → **Import** → select both JSON files.
3. Select the **Student Record Management - Local** environment from the top-right dropdown.
4. Open **Students CRUD** and run the requests from top to bottom (or use the Collection Runner on the whole collection):
   1. **Add Student** → `201`; saves `studentId` and `createdRollNumber` into the environment. The roll number uses `{{$timestamp}}` so every run creates a unique record.
   2. **Get All Students** → `200`, `count` matches the array length.
   3. **Get Student by ID** → `200` for the newly created `{{studentId}}`.
   4. **Update Student** → `200` with the updated name, email, semester, section and address.
   5. **Delete Student** → `200`; clears `studentId` and stores `deletedStudentId`.
   6. **Get Deleted Student - 404** → confirms the record is really gone from MongoDB.
5. **Search** folder:
   - **Search by Name** (`?name=Ali`) → `200`, returns Ali Hassan.
   - **Search by Roll Number** (`?rollNumber=FA22`) → `200`, returns the FA22 batch. (The parameter is `rollNumber`.)
6. **Validation & Error Handling** folder:
   - Duplicate roll number (`FA22-BCS-001`) → `409`.
   - Invalid email → `400` with `errors.email`.
   - Missing required fields → `400` with all eight field messages.
   - Invalid semester (`9`) → `400`.
   - Invalid student id → `400`.
   - Non-existing student → `404`.
   - Missing search query → `400`.
   - Unknown route → `404`.
7. Every request includes **Tests** (visible in the response pane's *Test Results* tab). All 16 requests / 35 tests pass against the running backend, and the demo student created by the collection is deleted again by the Delete request so the database stays at 10 demo records.

Screenshots to capture from Postman are listed in [`docs/SCREENSHOTS.md`](docs/SCREENSHOTS.md).

---

## 17. Database Setup and Seed Instructions

1. Ensure MongoDB is running (local service or Atlas; see section 10).
2. Configure `server/.env` with a real `MONGODB_URI` (for example `mongodb://127.0.0.1:27017/student_record_management`).
3. Insert the demonstration students:
   ```bash
   cd server
   npm run seed
   ```
   The script only inserts records whose roll number is missing (`$setOnInsert` + `upsert`). It **never overwrites or deletes existing records** and is safe to run repeatedly. It contains 10 fictional students (Computer Science, Software Engineering, Electrical Engineering, Information Technology, Business Administration, Mechanical Engineering; semesters 1–7).
4. Verify in MongoDB:
   ```powershell
   mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "db.students.countDocuments()"              # expect >= 10
   mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "JSON.stringify(db.students.getIndexes())"  # _id_ and rollNumber_1 (unique)
   ```
   Or verify through the API: `curl.exe -s http://localhost:5000/api/students`.
5. Run the backend tests (separate `_test` database, dropped afterwards):
   ```bash
   cd server
   npm test
   ```

Schema, all 10 demo records and more verification queries: [`docs/DATABASE_SETUP.md`](docs/DATABASE_SETUP.md).

---

## 18. Screenshots

Real screenshots of the running frontend are stored in **`docs/screenshots/frontend/`**:

| File | Captured page |
| --- | --- |
| `01-dashboard.png` | Dashboard — 10 students / 6 departments / 7 semesters from real data |
| `02-view-students.png` | View Students table with real records and pagination |
| `03-search-results.png` | Backend search result for `Ali` |
| `04-student-details.png` | Student Details for Ali Hassan |
| `05-update-student.png` | Update Student form pre-filled from the backend |
| `06-add-student-form.png` | Add Student form filled in |
| `07-validation-errors.png` | Client-side validation errors on empty submit |
| `08-duplicate-roll-error.png` | Duplicate roll number rejected by the backend (409) |
| `09-mobile-view-students.png` | Mobile responsive card layout of View Students |

Postman and MongoDB screenshots require manual capture (Postman and MongoDB Compass were not installed in the build environment). Exact capture steps, file names and expected results are listed in [`docs/SCREENSHOTS.md`](docs/SCREENSHOTS.md). No fake screenshots were created.

---

## 19. Common Errors and Solutions

| Symptom | Solution |
| --- | --- |
| `Failed to connect to MongoDB: ... ECONNREFUSED` | Start the MongoDB service or fix `MONGODB_URI`. See section 10 / `docs/DATABASE_SETUP.md`. |
| `MONGODB_URI is not configured` | Copy `server/.env.example` to `server/.env` and set a real connection string. |
| `Port 5000 is already in use` | Stop the other process or change `PORT` in `server/.env` (and `VITE_API_BASE_URL` in `client/.env` if you change the port). |
| Pages show "Cannot reach the backend server…" or "Unable to load students" | Start the backend (`cd server && npm start`) on port 5000 and check `VITE_API_BASE_URL` in `client/.env` (defaults to `http://localhost:5000/api`). Use the **Try again** button after the API is back. |
| Pages load but show "No students yet" | The API is reachable but the database is empty. Add a student in the UI or run `cd server && npm run seed`. |
| "A student with this roll number already exists" / `409` | Roll numbers are unique (MongoDB index `rollNumber_1`). Use a different roll number. |
| "Student not found" on Details/Edit | The id is invalid (400) or the record no longer exists (404, e.g. already deleted). Go back to the student list. |
| `Database is currently unavailable. Please try again later.` (`503`) | MongoDB stopped while the server was running. Restart MongoDB; the API recovers without restarting the server. |
| `npm test` fails with a configuration error | `server/.env` must contain a real `MONGODB_URI`; tests use `<database>_test` and drop it afterwards. |
| `npm run dev` restarts mid-request on Windows | Use `npm start` for stable demonstrations/tests (`node --watch` restarts on file changes). |
| Atlas: `bad auth` or timeout | Verify database user credentials, URL-encode special characters in the password, and add your IP in Network Access. |
| Invalid JSON in Postman body | Send the request with **Body → raw → JSON** and `Content-Type: application/json`. |

---

## 20. Testing and Verification

### Backend integration tests

```bash
cd server
npm test
```

- 13 tests using `node:test` against the real Express app and a real MongoDB test database (`student_record_management_test`), dropped after the run. No mocked database or fake responses.
- Coverage: create, trimming/normalization, duplicate roll number (409) + unique index, validation errors, malformed JSON, list all, get by id / invalid id (400) / missing (404), update + validation + duplicate roll number on update, delete + 404, search by name, search by roll number, combined search, invalid search queries, regex escaping, and unknown routes.

### Frontend checks

```bash
cd client
npm run lint     # oxlint — 0 warnings
npm run build    # production build in client/dist/
```

### Postman collection

The collection was executed request-by-request (all 16 requests, 35 test assertions) against the running backend with real MongoDB; all passed and the database was restored to 10 demo records afterward. See section 16.

### End-to-end browser verification

The integrated app (real Express API + MongoDB) was verified in a headless browser: startup `GET /api/students`, dashboard statistics from real data, listing, add, search by name and by roll number, no-match state, details (including direct URL, invalid and missing ids), update (including duplicate-roll rejection on update and server-normalized values), delete with confirmation / cancel / failure handling, dashboard updates after every CRUD operation, client-side validation, backend error messages, API failure + retry states, double-submit prevention, responsive layouts at desktop/tablet/mobile, and 0 console errors.

The actual Phase 4 results (database verification, backend tests, 44-check live API test, Postman collection run, 47-check UI audit, backend/MongoDB-unavailable handling, builds) are recorded in [`docs/FINAL_VERIFICATION.md`](docs/FINAL_VERIFICATION.md).

### Manual end-to-end checklist

1. Start MongoDB, then `cd server && npm start` (port 5000) and `cd client && npm run dev` (port 5173).
2. Open <http://localhost:5173> — Dashboard should show 10 students, 6 departments and 7 semesters from the demo data.
3. Add a student (also try a duplicate roll number and an invalid email).
4. View Students: search by name and by roll number, use department/semester filters, open Details, edit the record, then delete it and confirm the dialog.
5. Check the Dashboard after each change — totals, department/semester overviews and recent records update from the real data.

---

## 21. Project Phases Delivered

- **Part 1 (done):** foundation, backend, database model, six API endpoints, 13 integration tests and seed script.
- **Part 2 (done):** complete React frontend UI — dashboard layout, Dashboard, Add Student, View Students, Update Student, Student Details and Not Found pages, reusable components, client-side validation and responsive navy/white styling.
- **Part 3 (done):** frontend ↔ backend integration through `studentService.js` / `StudentsProvider` — real data loading, CRUD, backend search, server-side error display, double-submit protection, dashboard sync and loading/error/retry states.
- **Part 4 (done):** final audit, extended 10-record demo database (existing records preserved), Postman collection + environment verified against the live API, real frontend screenshots, complete documentation (`README.md` + `docs/`), lint/build/tests re-run and final QA.

### Related documentation

| Document | Contents |
| --- | --- |
| [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md) | Full API reference, error responses, validation rules, curl examples |
| [`docs/DATABASE_SETUP.md`](docs/DATABASE_SETUP.md) | MongoDB connection, schema, unique index, 10 demo records, verification queries |
| [`docs/FINAL_VERIFICATION.md`](docs/FINAL_VERIFICATION.md) | Phase 4 verification record with actual test results |
| [`docs/SCREENSHOTS.md`](docs/SCREENSHOTS.md) | Captured frontend screenshots + manual Postman/MongoDB screenshot checklists |
| `docs/postman/` | Postman collection and environment JSON files |
| `docs/screenshots/frontend/` | Real screenshots captured from the running app |
