# API Documentation — Student Record Management System

Base URL (local): `http://localhost:5000/api`

All endpoints accept and return JSON (`Content-Type: application/json`).
Successful responses contain `"success": true`; error responses contain `"success": false` and a human-readable `"message"` (validation errors also include an `"errors"` object keyed by field name).

> This file documents the API implemented in `server/`. It was verified against the running Express server and MongoDB; no response examples are invented.

---

## Endpoint summary

| # | Method | Endpoint | Purpose | Success status |
| --- | --- | --- | --- | --- |
| 1 | `POST` | `/api/students` | Add a new student | `201 Created` |
| 2 | `GET` | `/api/students` | Get all students (newest first) | `200 OK` |
| 3 | `GET` | `/api/students/:id` | Get one student by MongoDB ObjectId | `200 OK` |
| 4 | `PUT` | `/api/students/:id` | Update a student (only supplied fields) | `200 OK` |
| 5 | `DELETE` | `/api/students/:id` | Delete a student | `200 OK` |
| 6 | `GET` | `/api/students/search?name=Ali` | Search students by name | `200 OK` |
| 7 | `GET` | `/api/students/search?rollNumber=FA22` | Search students by roll number | `200 OK` |

> The search query parameter for roll numbers is **`rollNumber`** (camelCase), not `roll`.
> Both `name` and `rollNumber` can be combined; at least one is required.

---

## 1. Add a student — `POST /api/students`

Request body (all fields required):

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

Response `201 Created`:

```json
{
  "success": true,
  "message": "Student created successfully",
  "data": {
    "_id": "6b2bcb954971fd863b97b3bc",
    "studentName": "Demo Postman Student",
    "rollNumber": "SP25-CS-101",
    "email": "demo.postman@example.com",
    "department": "Computer Science",
    "semester": 4,
    "section": "A",
    "contactNumber": "0300-1112233",
    "address": "House 10, Street 2, Islamabad",
    "createdAt": "2026-12-23T18:20:00.000Z",
    "updatedAt": "2026-12-23T18:20:00.000Z"
  }
}
```

- `rollNumber` is trimmed and uppercased, `email` is trimmed and lowercased, `section` is trimmed and uppercased.
- Duplicate roll number (case-insensitive, enforced by the MongoDB unique index) → `409 Conflict`.
- Validation failure → `400 Bad Request` with `errors`.

---

## 2. Get all students — `GET /api/students`

Response `200 OK`:

```json
{
  "success": true,
  "count": 10,
  "data": [ /* student objects, newest first */ ]
}
```

---

## 3. Get a student by ID — `GET /api/students/:id`

Response `200 OK`:

```json
{ "success": true, "data": { /* student object */ } }
```

Errors:

- Invalid MongoDB ObjectId → `400 Bad Request`
  `{ "success": false, "message": "Invalid id: \"not-a-valid-id\" is not a valid MongoDB ObjectId" }`
- Valid ObjectId but no record → `404 Not Found`
  `{ "success": false, "message": "Student not found" }`

---

## 4. Update a student — `PUT /api/students/:id`

Send any subset of the eight editable fields. Example:

```json
{
  "studentName": "Demo Postman Student (Updated)",
  "email": "demo.updated@example.com",
  "semester": 6,
  "section": "B",
  "address": "Updated Address, Lahore"
}
```

Response `200 OK`:

```json
{
  "success": true,
  "message": "Student updated successfully",
  "data": { /* updated student */ }
}
```

- Unknown fields such as `_id` or `createdAt` are ignored.
- Empty body (no editable fields) → `400 Bad Request` (`No valid fields were provided to update`).
- Validation runs on the new values (`runValidators: true`).
- Changing `rollNumber` to another student's roll number → `409 Conflict`.
- Invalid id → `400`; missing record → `404`.

---

## 5. Delete a student — `DELETE /api/students/:id`

Response `200 OK`:

```json
{
  "success": true,
  "message": "Student deleted successfully",
  "data": { /* deleted student */ }
}
```

- Invalid id → `400`; missing record (or already deleted) → `404`.

---

## 6. Search students — `GET /api/students/search`

| Query parameter | Example | Match behaviour |
| --- | --- | --- |
| `name` | `/api/students/search?name=Ali` | Case-insensitive partial match on `studentName` |
| `rollNumber` | `/api/students/search?rollNumber=FA22` | Case-insensitive partial match on `rollNumber` |

- Both may be combined: `/api/students/search?name=Ali&rollNumber=FA22` returns records matching **both** conditions.
- Regex special characters in the input are escaped and treated as plain text.
- Empty/whitespace parameter or no parameter at all → `400 Bad Request`.
- Response `200 OK`:

```json
{
  "success": true,
  "count": 1,
  "data": [ /* matching students, sorted by studentName */ ]
}
```

No matches returns `200 OK` with `"count": 0` and `"data": []`.

---

## Error responses

| Status | When | Example message |
| --- | --- | --- |
| `400` | Schema validation failed | `Validation failed` + `errors` per field |
| `400` | Invalid ObjectId in `:id` | `Invalid id: "abc" is not a valid MongoDB ObjectId` |
| `400` | Malformed JSON body | `Invalid JSON in request body` |
| `400` | Update with no editable fields | `No valid fields were provided to update` |
| `400` | Search without `name`/`rollNumber` | `Please provide a "name" or "rollNumber" query parameter` |
| `404` | Student not found / unknown route | `Student not found` / `The requested route was not found` |
| `409` | Duplicate roll number (MongoDB code `11000`) | `A student with this rollNumber already exists` + `errors.rollNumber` |
| `413` | Request body larger than 10 kb | `Request body is too large` |
| `503` | MongoDB unavailable | `Database is currently unavailable. Please try again later.` |
| `500` | Unexpected server error | `Internal server error` (details only logged on the server) |

Example `409` body (actual response):

```json
{
  "success": false,
  "message": "A student with this rollNumber already exists",
  "errors": { "rollNumber": "This rollNumber is already in use" }
}
```

Example `400` body for an invalid email (actual response):

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": { "email": "Please provide a valid email address" }
}
```

---

## Validation rules

Defined in `server/models/Student.js`; the React form (`client/src/utils/validators.js`) mirrors the same rules.

| Field | Type | Rules |
| --- | --- | --- |
| `studentName` | String | Required, trimmed, 2–100 characters |
| `rollNumber` | String | Required, trimmed, uppercased, 3–30 characters, only letters/numbers/hyphens, **unique** |
| `email` | String | Required, trimmed, lowercased, valid email format, max 254 characters |
| `department` | String | Required, trimmed, 2–100 characters |
| `semester` | Number | Required, whole number from 1 to 8 |
| `section` | String | Required, trimmed, uppercased, max 10 characters |
| `contactNumber` | String | Required, trimmed, 7–20 characters: digits, spaces, `-`, `(`, `)`, optional leading `+` |
| `address` | String | Required, trimmed, 3–300 characters |

Mongoose adds `createdAt` and `updatedAt` timestamps automatically and removes `__versionKey` from responses (`versionKey: false`).

---

## Quick curl examples (PowerShell: use `curl.exe` or `Invoke-RestMethod`)

```bash
# Create
curl -X POST http://localhost:5000/api/students \
  -H "Content-Type: application/json" \
  -d '{"studentName":"Ali Hassan","rollNumber":"FA22-BCS-001","email":"ali.hassan@example.com","department":"Computer Science","semester":5,"section":"A","contactNumber":"0300-1234567","address":"House 12, Islamabad"}'

# List all
curl http://localhost:5000/api/students

# Get one (replace with a real id)
curl http://localhost:5000/api/students/<id>

# Update
curl -X PUT http://localhost:5000/api/students/<id> \
  -H "Content-Type: application/json" \
  -d '{"semester":6}'

# Delete
curl -X DELETE http://localhost:5000/api/students/<id>

# Search by name and by roll number
curl "http://localhost:5000/api/students/search?name=Ali"
curl "http://localhost:5000/api/students/search?rollNumber=FA22"
```

---

## Postman collection

- Collection: `docs/postman/Student_Record_Management.postman_collection.json`
- Environment: `docs/postman/Student_Record_Management.postman_environment.json`

See `docs/SCREENSHOTS.md` (Postman section) and the README for step-by-step testing instructions.
