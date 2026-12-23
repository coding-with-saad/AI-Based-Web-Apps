# Screenshots — Captured Files and Manual Checklist

This folder contains **real application screenshots** captured from the running app (headless Microsoft Edge + live Vite frontend + live Express API + MongoDB demo database). No screenshot was edited, mocked, or fabricated.

---

## 1. Frontend screenshots — already captured

Location: `docs/screenshots/frontend/` (desktop captures at 1440 × 960 unless noted; the last one is mobile 390 × 844 at 2× pixel density).

| File | Page / state | What it shows |
| --- | --- | --- |
| `01-dashboard.png` | Dashboard | Stat cards **10 Total Students, 6 Departments, 7 Semesters**, Recent Student Records and Department Overview from real MongoDB data |
| `02-view-students.png` | View Students | Real records table (8 per page) with pagination, search box and filters |
| `03-search-results.png` | Search results | Backend search for `Ali` returning **Ali Hassan** (`FA22-BCS-001`) |
| `04-student-details.png` | Student Details | All 8 fields of Ali Hassan from `GET /api/students/:id`, plus timestamps and Edit action |
| `05-update-student.png` | Update Student | Pre-filled edit form loaded from the backend (`GET /api/students/:id`) |
| `06-add-student-form.png` | Add Student | Filled 8-field form before submitting |
| `07-validation-errors.png` | Validation errors | Empty submit showing per-field required messages (client-side validation, no API request) |
| `08-duplicate-roll-error.png` | Backend validation error | Duplicate roll number `FA22-BCS-001` rejected by the backend (`409`) with an error alert and field message |
| `09-mobile-view-students.png` | Mobile View Students | Responsive card layout (390 × 844) with the same real records |

To re-capture them yourself, start MongoDB, the backend and the frontend, then use the same routes as above in a browser and save PNG files here.

---

## 2. Postman screenshots — manual capture checklist

Postman was **not installed** in the environment where this project was prepared, so **no Postman screenshots were captured**. Use the steps below to capture them yourself (about 5 minutes).

### Setup

1. Start the backend: `cd server && npm start` (expects `MongoDB connected...` and `Server running on http://localhost:5000`).
2. Open Postman → **Import** → select:
   - `docs/postman/Student_Record_Management.postman_collection.json`
   - `docs/postman/Student_Record_Management.postman_environment.json`
3. Select the **Student Record Management - Local** environment (top-right dropdown).
4. Run the requests in order (top to bottom). The Create request saves `studentId` into the environment; Get by ID, Update, Delete and Get Deleted Student reuse it automatically.

| # | Screenshot to capture | Request to open | Expected result to show in the response pane |
| --- | --- | --- | --- |
| 1 | **POST request + successful response** | *Students CRUD → Add Student* | `201 Created`, `"success": true`, `"message": "Student created successfully"`, saved `_id`, normalized uppercase `rollNumber` |
| 2 | **GET all students** | *Students CRUD → Get All Students* | `200 OK`, `count` ≥ 10, student array from MongoDB |
| 3 | **GET student by ID** | *Students CRUD → Get Student by ID* | `200 OK`, the student whose `_id` matches `{{studentId}}` |
| 4 | **PUT update** | *Students CRUD → Update Student* | `200 OK`, `"Student updated successfully"`, updated name, email, `semester: 6`, `section: "B"` |
| 5 | **DELETE request** | *Students CRUD → Delete Student* | `200 OK`, `"Student deleted successfully"` |
| 6 | **Search by name** | *Search → Search by Name* (`name=Ali`) | `200 OK`, Ali Hassan returned |
| 7 | **Search by roll number** | *Search → Search by Roll Number* (`rollNumber=FA22`) | `200 OK`, FA22 batch students returned |
| 8 | **Duplicate roll number / validation failure** | *Validation & Error Handling → Duplicate Roll Number* (and optionally Invalid Email / Missing Required Fields) | `409 Conflict` with `rollNumber` error message (or `400` with field errors) |

Tips for clear screenshots: maximize Postman, keep the request URL, method, body and **Test Results** tab visible. Save files as `docs/screenshots/postman/01-post-create.png` … `08-post-duplicate-roll.png`.

---

## 3. MongoDB screenshots — manual capture checklist

MongoDB Compass (or `mongosh` in a terminal) can be used to capture the database state. Compass was not available in this environment, so **no MongoDB screenshots were captured**; the database state itself was verified with `mongosh` (see `docs/DATABASE_SETUP.md`).

### Capture steps

1. Start MongoDB locally (service `MongoDB`, port `27017`).
2. Open **MongoDB Compass** → connect to `mongodb://127.0.0.1:27017`.
3. Open database `student_record_management` → collection `students`.
4. Capture:
   - **Collection view** showing the `students` collection and the **Indexes** tab (`_id_` and `rollNumber_1` unique).
   - **Documents list** showing at least **10 records** (use the list view with `studentName`, `rollNumber`, `department`, `semester` columns visible; page size ≥ 10 so all rows are on one screen).
   - **One expanded document** showing all required fields: `studentName`, `rollNumber`, `email`, `department`, `semester`, `section`, `contactNumber`, `address` (plus `createdAt`/`updatedAt`).
5. Save files as `docs/screenshots/mongodb/01-collection.png`, `02-ten-records.png`, `03-document-fields.png`.

If Compass is not available, you can take a terminal screenshot after running:

```powershell
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "db.students.find({}, { studentName: 1, rollNumber: 1, email: 1, department: 1, semester: 1, section: 1, contactNumber: 1, address: 1 }).forEach(printjson)"
```
