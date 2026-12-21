# Student Record Management System

A full-stack university lab assignment built with **React.js + Vite**, **Bootstrap**, **JavaScript (ES6+)**, **Node.js**, **Express.js**, **MongoDB**, and **Mongoose**.

> **Scope:** **Part 1** (project foundation, database model, REST API) and **Part 2** (complete React admin dashboard UI) are delivered. Connecting the React pages to the live API is Part 3 and has **not** been started — Part 2 is UI only and never shows fake data or fake success messages.

---

## 1. Features delivered

### Part 1 — Backend and foundation

- Clean separation of frontend (`client/`) and backend (`server/`).
- Express REST API with CORS, JSON parsing, and consistent JSON responses.
- MongoDB connection through Mongoose using environment variables (`dotenv`).
- `Student` model with validation rules, trimming, normalization, and a **unique index** on `rollNumber`.
- Six API operations: create, list, get one, update, delete, and search.
- Central error handling for validation errors, duplicate roll numbers, invalid ObjectIds, malformed JSON, and database failures.
- Integration tests (`node:test`) that run against a real MongoDB test database.
- Seed script with sample students for manual testing.

### Part 2 — React frontend (UI only)

- **Admin dashboard layout**: navy sidebar (Dashboard, Add Student, View Students), top bar with app name/logo, page title, current date and admin profile, content area and footer. Responsive off-canvas sidebar on tablet/mobile.
- **Dashboard** (`/dashboard`): stat cards (Total Students, Departments, Semesters), Recent Student Records, Department Overview and Semester Overview — every number is calculated from the shared student state, with proper empty states when there is no data.
- **Add Student** (`/students/add`): controlled form with all 8 fields, validation on blur/change/submit mirroring the backend rules, inline error messages, Reset and an honest notice that saving is not connected yet.
- **View Students** (`/students`): search by name/roll number/email, department and semester filters, Clear filters, result count, pagination (8 per page), loading/error/empty states, "no matching students" state, desktop table (8 columns with View/Edit/Delete actions) and a card list on smaller screens, plus a delete confirmation dialog. Deleting is not connected yet and says so honestly.
- **Update Student** (`/students/:id/edit`): pre-filled form for an existing student, validation, Cancel and Update with an honest "not saved" notice; graceful "Student not found" state for missing/invalid ids.
- **Student Details** (`/students/:id`): profile card and all 8 fields (plus created/updated timestamps when available), Edit shortcut and back navigation; graceful "Student not found" state.
- **Not Found** page for unknown routes, rendered inside the dashboard layout.
- Consistent navy/white/blue theme, Inter typography, rounded cards, subtle hover effects, accessible labels/ARIA attributes and reduced-motion support.

> **Important (Part 2 data layer):** the shared student state (`StudentsProvider`) is intentionally **empty** in Part 2. No fake records, no fake statistics and no fake success messages are used. Pages are already written against the shared state (`students`, `loading`, `error`), and `client/src/services/studentService.js` contains the Axios calls for all six endpoints — ready to be wired up in Part 3.

---

## 2. Project structure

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
│   │   │   └── StudentsProvider.jsx     # Shared student state (empty in Part 2)
│   │   ├── hooks/
│   │   │   ├── usePagination.js         # Client-side pagination helper
│   │   │   └── useStudents.js           # Reads the shared student state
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
│   │   │   ├── api.js                   # Axios instance (API base URL)
│   │   │   └── studentService.js        # API helpers for Part 3 (not called yet)
│   │   ├── utils/
│   │   │   ├── constants.js             # Departments, semesters, sections, page size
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
├── server/                          # Node.js + Express + MongoDB backend
│   ├── config/
│   │   └── db.js                    # Mongoose connection
│   ├── controllers/
│   │   └── studentController.js     # API logic (async/await + try/catch)
│   ├── middleware/
│   │   ├── errorMiddleware.js       # 404 handler + central error handler
│   │   └── validateObjectId.js      # Rejects invalid MongoDB ObjectIds
│   ├── models/
│   │   └── Student.js               # Mongoose schema with validation
│   ├── routes/
│   │   └── studentRoutes.js         # /api/students routes
│   ├── scripts/
│   │   └── seedStudents.js          # Inserts sample students (idempotent)
│   ├── tests/
│   │   └── students.test.js         # Integration tests against MongoDB
│   ├── .env.example                 # PORT, MONGODB_URI
│   ├── app.js                       # Express app (middleware + routes)
│   ├── server.js                    # Loads env, connects DB, starts server
│   └── package.json
├── .gitignore                       # Ignores node_modules, .env, dist, logs
└── README.md
```

> `server/.env`, `node_modules/`, `client/dist/` and other generated files are not committed.

---

## 3. Prerequisites

- **Node.js 18 or newer** and npm (developed on Node 24, npm 11).
- **MongoDB** running locally or a **MongoDB Atlas** connection string.

---

## 4. Environment configuration

### Backend (`server/.env`)

Copy the example file and edit it:

```bash
cd server
# Windows PowerShell
Copy-Item .env.example .env
# macOS / Linux
cp .env.example .env
```

`server/.env.example` contains:

```env
PORT=5000
MONGODB_URI=your_mongodb_connection_string
```

Set `MONGODB_URI` to a real connection string:

| Setup | `MONGODB_URI` value |
| --- | --- |
| Local MongoDB (default port, no auth) | `mongodb://127.0.0.1:27017/student_record_management` |
| Local MongoDB with username/password | `mongodb://<user>:<password>@127.0.0.1:27017/student_record_management?authSource=admin` |
| MongoDB Atlas | `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/student_record_management?retryWrites=true&w=majority` |

**Never commit `server/.env`.** It is ignored by `.gitignore`; only `.env.example` is tracked. The connection string is read from the environment and is never hardcoded.

### Frontend (`client/.env`)

Optional. The default API base URL is `http://localhost:5000/api`. To change it, copy `client/.env.example` to `client/.env` and edit:

```env
VITE_API_BASE_URL=http://localhost:5000/api
```

---

## 5. MongoDB setup

### Option A — Local MongoDB on Windows

1. Install **MongoDB Community Server** (includes `mongod` and `mongosh`).
2. Make sure the MongoDB Windows service is running:

   ```powershell
   Get-Service -Name MongoDB
   # Start it if it is stopped (run PowerShell as Administrator)
   Start-Service -Name MongoDB
   ```

3. Test the connection:

   ```powershell
   mongosh --eval "db.runCommand({ ping: 1 })"
   ```

   You should see `{ ok: 1 }`.
4. Use `MONGODB_URI=mongodb://127.0.0.1:27017/student_record_management` in `server/.env`.

The database and the `students` collection are created automatically on first write.

### Option B — MongoDB Atlas (cloud)

1. Create a free cluster at <https://www.mongodb.com/cloud/atlas>.
2. Under **Database Access**, create a user with read/write access.
3. Under **Network Access**, add your IP address (or `0.0.0.0/0` for temporary testing).
4. Click **Connect → Drivers** and copy the connection string. Insert your database name, for example `...mongodb.net/student_record_management?retryWrites=true&w=majority`.
5. Put that string in `server/.env` as `MONGODB_URI`.

### If MongoDB is unavailable

The backend does **not** substitute an in-memory array or fake storage. If MongoDB cannot be reached:

- The server prints `Failed to connect to MongoDB: ...`, shows a fix hint, and exits with code `1` on startup.
- If the database goes down while the server is running, the API responds with **503** and a safe message (`Database is currently unavailable. Please try again later.`).

Checklist when the connection fails:

1. Is the MongoDB service (or Atlas cluster) running and reachable?
2. Does `server/.env` exist and contain a real `MONGODB_URI` (not the placeholder)?
3. For Atlas: is your current IP whitelisted and are the username/password correct? URL-encode special characters in the password.
4. Is port `27017` blocked by a firewall or already used by another process?

---

## 6. Installation and running

### Backend

```bash
cd server
npm install
npm run seed     # optional: insert 5 sample students
npm run dev      # starts on http://localhost:5000 with auto-restart
# or: npm start
```

Expected startup output:

```text
MongoDB connected: 127.0.0.1/student_record_management
Server running on http://localhost:5000
API base URL: http://localhost:5000/api/students
```

### Frontend

Open a second terminal:

```bash
cd client
npm install
npm run dev      # http://localhost:5173
```

Open <http://localhost:5173> to open the admin dashboard (the root URL redirects to `/dashboard`).

### Backend scripts

| Command | Description |
| --- | --- |
| `npm start` | Start the server with Node.js |
| `npm run dev` | Start with `node --watch` (auto-restart on file changes) |
| `npm run seed` | Insert sample students (safe to run multiple times; no duplicates) |
| `npm test` | Run the integration tests against the MongoDB test database |

> `npm test` uses a **separate database** derived from your `MONGODB_URI` (database name + `_test`) so it never touches your development data. You can also set `MONGODB_URI_TEST` explicitly. The test database is dropped after the tests finish.

### Frontend scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Create a production build in `client/dist/` |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run oxlint |

---

## 7. Frontend (Part 2): routes, behaviour and data layer

### Routes

| Route | Page | Notes |
| --- | --- | --- |
| `/` | — | Redirects to `/dashboard` |
| `/dashboard` | Dashboard | Stat cards, recent records, department and semester overviews |
| `/students` | View Students | Search, filters, pagination, table/cards, delete confirmation |
| `/students/add` | Add Student | 8-field controlled form (Add + Reset) |
| `/students/:id` | Student Details | All 8 fields, Edit shortcut, "Student not found" state |
| `/students/:id/edit` | Update Student | Pre-filled form (Update + Cancel), "Student not found" state |
| `*` | Not Found | 404 page inside the dashboard layout |

All routes are nested inside `DashboardLayout` using React Router's `<Outlet />`, so the sidebar and top bar stay visible while only the page content changes. The top bar's page title comes from `utils/pageTitles.js`.

### Validation rules (same as the backend)

`client/src/utils/validators.js` mirrors `server/models/Student.js` so mistakes are caught before any request is made:

| Field | Rule |
| --- | --- |
| `studentName` | Required, 2–100 characters |
| `rollNumber` | Required, 3–30 characters, letters/numbers/hyphens only (e.g. `FA22-BCS-001`); uppercased before sending |
| `email` | Required, valid email format; lowercased before sending |
| `department` | Required, selected from the department list |
| `semester` | Required, whole number from 1 to 8 |
| `section` | Required, selected from A–D; uppercased before sending |
| `contactNumber` | Required, 7–20 characters: digits, spaces, `-`, `(`, `)`, optional leading `+` |
| `address` | Required, 3–300 characters |

A field is validated when it loses focus, again while typing once it has been touched, and all fields are validated on submit. When submission fails, focus moves to the first invalid field.

### How each state is shown

- **Loading / error / empty**: every page reads `students`, `loading` and `error` from `useStudents()`. Loading shows a spinner block, error shows an error block with a retry button, and empty shows a friendly message.
- **No students yet vs no matches**: View Students distinguishes between an empty store ("No students yet" + Add Student) and filters that match nothing ("No matching students" + Clear filters).
- **Missing student**: `/students/:id` and `/students/:id/edit` show a "Student not found" card for an unknown or invalid id, with links back to the list and to Add Student.
- **Responsive list**: at 1400px and wider the students are shown in a fixed-layout table with all eight columns (Actions always visible). Below 1400px the same records are shown as compact cards. Filters and pagination work identically in both layouts.

### What is intentionally not connected yet (Part 3)

The backend API is complete, but Part 2 is **UI only**:

- `StudentsProvider` starts with `students = []`, `loading = false`, `error = null`. It does not call the API and contains no sample records.
- A valid Add or Update submit shows an informational notice that saving is not connected yet and that nothing was saved.
- Confirming a delete shows a similar notice and removes nothing.
- `client/src/services/studentService.js` already defines `fetchStudents`, `fetchStudentById`, `searchStudents`, `createStudent`, `updateStudent` and `deleteStudent` using the existing Axios instance (`services/api.js`, base URL `VITE_API_BASE_URL` or `http://localhost:5000/api`). These functions are ready to be wired into `StudentsProvider` and the pages in Part 3.

---

## 8. API reference

**Base URL:** `http://localhost:5000/api/students`

All responses are JSON. Successful responses include `success: true`; error responses include `success: false` and a `message`.

### Student fields

| Field | Type | Required | Validation |
| --- | --- | --- | --- |
| `studentName` | String | Yes | Trimmed, 2–100 characters |
| `rollNumber` | String | Yes | Trimmed, uppercased, **unique**, 3–30 characters, only letters, numbers and hyphens (`A–Z`, `0–9`, `-`) |
| `email` | String | Yes | Trimmed, lowercased, valid email format |
| `department` | String | Yes | Trimmed, 2–100 characters |
| `semester` | Number | Yes | Whole number from 1 to 8 |
| `section` | String | Yes | Trimmed, uppercased, up to 10 characters |
| `contactNumber` | String | Yes | 7–20 characters: digits, spaces, `-`, `(`, `)`, optional leading `+` |
| `address` | String | Yes | Trimmed, 3–300 characters |

Mongoose also adds `createdAt` and `updatedAt` timestamps automatically. The database enforces `rollNumber` uniqueness with a unique index, so duplicate roll numbers (even with different letter casing, e.g. `fa22-bcs-001` vs `FA22-BCS-001`) are rejected with **409 Conflict**.

### Endpoints

| # | Method | Endpoint | Purpose | Success |
| --- | --- | --- | --- | --- |
| 1 | `POST` | `/api/students` | Create a student | `201 Created` |
| 2 | `GET` | `/api/students` | List all students (newest first) | `200 OK` |
| 3 | `GET` | `/api/students/:id` | Get one student by ObjectId | `200 OK` |
| 4 | `PUT` | `/api/students/:id` | Update a student (only supplied fields) | `200 OK` |
| 5 | `DELETE` | `/api/students/:id` | Delete a student | `200 OK` |
| 6 | `GET` | `/api/students/search` | Search by `name` and/or `rollNumber` | `200 OK` |

#### 1. Create a student — `POST /api/students`

```json
{
  "studentName": "Ali Hassan",
  "rollNumber": "FA22-BCS-001",
  "email": "ali.hassan@example.com",
  "department": "Computer Science",
  "semester": 5,
  "section": "A",
  "contactNumber": "0300-1234567",
  "address": "House 12, Street 4, F-8/3, Islamabad"
}
```

Response `201`:

```json
{
  "success": true,
  "message": "Student created successfully",
  "data": {
    "_id": "6b29499226a07635371a7633",
    "studentName": "Ali Hassan",
    "rollNumber": "FA22-BCS-001",
    "email": "ali.hassan@example.com",
    "department": "Computer Science",
    "semester": 5,
    "section": "A",
    "contactNumber": "0300-1234567",
    "address": "House 12, Street 4, F-8/3, Islamabad",
    "createdAt": "2026-12-21T10:00:00.000Z",
    "updatedAt": "2026-12-21T10:00:00.000Z"
  }
}
```

#### 2. List all students — `GET /api/students`

Response `200`:

```json
{ "success": true, "count": 2, "data": [ /* student objects */ ] }
```

#### 3. Get one student — `GET /api/students/:id`

Response `200`: `{ "success": true, "data": { /* student */ } }`

#### 4. Update a student — `PUT /api/students/:id`

Send any subset of the editable fields, for example:

```json
{ "semester": 6, "address": "New Address, Lahore" }
```

Response `200`:

```json
{ "success": true, "message": "Student updated successfully", "data": { /* updated student */ } }
```

Only the 8 documented fields are accepted; unknown fields (such as `_id` or `createdAt`) are ignored. Validation rules are applied to the update.

#### 5. Delete a student — `DELETE /api/students/:id`

Response `200`:

```json
{ "success": true, "message": "Student deleted successfully", "data": { /* deleted student */ } }
```

#### 6. Search students — `GET /api/students/search`

Query parameters (at least one is required):

| Parameter | Example | Behaviour |
| --- | --- | --- |
| `name` | `/api/students/search?name=Ali` | Case-insensitive partial match on `studentName` |
| `rollNumber` | `/api/students/search?rollNumber=FA22` | Case-insensitive partial match on `rollNumber` |

- Both can be combined: `/api/students/search?name=Ali&rollNumber=FA22` returns students matching **both** conditions.
- Special regular-expression characters in the query are escaped and matched as plain text.
- Response `200`: `{ "success": true, "count": 1, "data": [ /* matches */ ] }`
- If neither parameter is given: `400 Bad Request`.

### Error responses

| Status | When | Example body |
| --- | --- | --- |
| `400` | Validation fails | `{ "success": false, "message": "Validation failed", "errors": { "email": "Please provide a valid email address" } }` |
| `400` | Invalid MongoDB ObjectId in `:id` | `{ "success": false, "message": "Invalid id: \"12345\" is not a valid MongoDB ObjectId" }` |
| `400` | Malformed JSON body / empty update / invalid search query | `{ "success": false, "message": "Invalid JSON in request body" }` |
| `404` | Student not found / unknown route | `{ "success": false, "message": "Student not found" }` |
| `409` | Duplicate roll number (MongoDB error code `11000`) | `{ "success": false, "message": "A student with this rollNumber already exists", "errors": { "rollNumber": "This rollNumber is already in use" } }` |
| `413` | Request body larger than 10 kb | `{ "success": false, "message": "Request body is too large" }` |
| `503` | Database unavailable | `{ "success": false, "message": "Database is currently unavailable. Please try again later." }` |
| `500` | Unexpected error | `{ "success": false, "message": "Internal server error" }` (stack traces are never sent to clients; the real error is logged on the server) |

### Quick test commands

```bash
# Create
curl -X POST http://localhost:5000/api/students \
  -H "Content-Type: application/json" \
  -d "{\"studentName\":\"Ali Hassan\",\"rollNumber\":\"FA22-BCS-001\",\"email\":\"ali.hassan@example.com\",\"department\":\"Computer Science\",\"semester\":5,\"section\":\"A\",\"contactNumber\":\"0300-1234567\",\"address\":\"House 12, Islamabad\"}"

# List all
curl http://localhost:5000/api/students

# Search
curl "http://localhost:5000/api/students/search?name=Ali"
curl "http://localhost:5000/api/students/search?rollNumber=FA22"
```

(In PowerShell use `curl.exe` or `Invoke-RestMethod`.)

---

## 9. How a request flows through the backend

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

- Controllers catch errors and pass them to Express with `next(error)`; the central error handler turns Mongoose errors, duplicate key errors (`error.code === 11000`), cast errors, malformed JSON, and database connection errors into proper HTTP status codes.
- `GET /api/students/search` is declared **before** `GET /api/students/:id`; otherwise Express would treat the word `search` as an `:id`.
- `rollNumber` is uppercased and `email` is lowercased by Mongoose setters, so `fa22-bcs-001` and `FA22-BCS-001` are the same roll number and cannot both exist.

---

## 10. Testing

```bash
cd server
npm test
```

- The suite starts the real Express app on a random local port and calls it over HTTP, using the real MongoDB test database — there are no mocked responses or fake in-memory storage.
- 13 integration tests cover: create, trimming/normalization, duplicate roll number (409) + unique index check, validation errors, malformed JSON, list all, get by id / invalid id (400) / missing (404), update + validation + duplicate roll number on update, delete + 404, search by name, search by roll number, combined search, invalid search queries, regex escaping, and unknown routes.
- Requires MongoDB to be available. If no connection string is configured, the tests fail with a clear configuration error.

A manual end-to-end verification of all six endpoints against the running server (`http://localhost:5000`) is also performed with real HTTP requests; see the final report for results.

---

## 11. Part 1 vs Part 2 vs Part 3

**Part 1 (done):** foundation, backend, database model, six API endpoints, integration tests and seed script.

**Part 2 (done — this deliverable):** the complete React frontend UI — dashboard layout, Dashboard, Add Student, View Students (search, department/semester filters, pagination, loading/empty/error states, View/Edit/Delete actions), Update Student, Student Details and Not Found pages, reusable components, client-side validation and responsive navy/white styling. The UI runs on an intentionally empty shared state and does not show fake records or fake success messages.

**Part 3 (not started):** connect the React pages to the Express API through `studentService.js` — load students into `StudentsProvider`, create/update/delete for real, show server-side errors (for example duplicate roll number) and success messages.

---

## 12. Troubleshooting

| Symptom | Solution |
| --- | --- |
| `Failed to connect to MongoDB: ... ECONNREFUSED` | Start the MongoDB service or fix `MONGODB_URI`. See section 5. |
| `MONGODB_URI is not configured` | Copy `server/.env.example` to `server/.env` and set a real connection string. |
| `Port 5000 is already in use` | Stop the other process or change `PORT` in `server/.env` (and `VITE_API_BASE_URL` in `client/.env` if you change the port). |
| Add/Update shows "not connected yet" notice, View Students shows "No students yet" | Expected in Part 2: the UI is complete but the API is wired up in Part 3. See section 7. |
| Atlas: `bad auth` or timeout | Verify database user credentials and Network Access IP allowlist in Atlas. |
