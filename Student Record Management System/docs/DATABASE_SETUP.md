# MongoDB Database Setup & Demonstration Data

This project stores student records in **MongoDB** through **Mongoose**.
All credentials come from `server/.env` (never committed) — no connection string or password is hardcoded in source code.

---

## 1. Connection configuration

`server/.env` (copy from `server/.env.example`):

```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/student_record_management
```

| Setup | `MONGODB_URI` |
| --- | --- |
| Local MongoDB (default port, no auth) | `mongodb://127.0.0.1:27017/student_record_management` |
| Local MongoDB with auth | `mongodb://<user>:<password>@127.0.0.1:27017/student_record_management?authSource=admin` |
| MongoDB Atlas | `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/student_record_management?retryWrites=true&w=majority` |

The server connects on startup and exits with a clear message if MongoDB is unreachable. If the database goes down while the server is running, the API returns `503` with `Database is currently unavailable. Please try again later.`

Check the connection:

```powershell
Get-Service -Name MongoDB          # Windows service status
mongosh --eval "db.runCommand({ ping: 1 })"
```

---

## 2. Database and collection

| Item | Value |
| --- | --- |
| Database | `student_record_management` (from `MONGODB_URI`) |
| Collection | `students` |
| Model | `server/models/Student.js` |
| Test database | `student_record_management_test` (created/dropped by `npm test`, never touches the development data) |

The database and collection are created automatically on the first write (seed or API create).

### Schema — required fields

| Field | BSON type | Constraints |
| --- | --- | --- |
| `studentName` | String | Required, 2–100 chars, trimmed |
| `rollNumber` | String | Required, unique (unique index), uppercased, 3–30 chars, `[A-Z0-9-]` |
| `email` | String | Required, valid email, lowercased, max 254 |
| `department` | String | Required, 2–100 chars |
| `semester` | Number (Int) | Required, 1–8 |
| `section` | String | Required, uppercased, max 10 |
| `contactNumber` | String | Required, 7–20 chars, digits/space/`-`/`(`/`)`, optional leading `+` |
| `address` | String | Required, 3–300 chars |
| `createdAt` / `updatedAt` | Date | Added automatically by Mongoose timestamps |

### Unique roll number enforcement

`rollNumber` has `unique: true` in the schema, which creates the MongoDB index **`rollNumber_1`**. Duplicate roll numbers (even with different letter casing, e.g. `fa22-bcs-001` vs `FA22-BCS-001`) are rejected by the database with error code `11000`, which the API maps to `409 Conflict`.

Verify the index and schema fields:

```powershell
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "JSON.stringify(db.students.getIndexes())"
```

Expected indexes: `_id_` and `rollNumber_1` (`unique: true`).

---

## 3. Demonstration data (10 fictional students)

`server/scripts/seedStudents.js` contains **10 fictional sample students**. Running the seed script:

- inserts only records whose roll number is not already present (`$setOnInsert` with `upsert`),
- **never overwrites or deletes existing records**,
- is safe to run multiple times (second run reports `0 student(s) added, 10 already existed`).

Run it:

```bash
cd server
npm run seed
```

Expected output on an empty database (or when only the previous 5 records exist):

```text
MongoDB connected: 127.0.0.1/student_record_management
Seed complete: 5 student(s) added, 5 already existed.
Total students in database: 10
```

The 10 demonstration records:

| # | Student Name | Roll Number | Email | Department | Sem | Sec | Contact | Address |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Ali Hassan | `FA22-BCS-001` | ali.hassan@example.com | Computer Science | 5 | A | 0300-1234567 | House 12, Street 4, F-8/3, Islamabad |
| 2 | Ayesha Khan | `FA22-BCS-002` | ayesha.khan@example.com | Computer Science | 5 | A | 0301-2345678 | Flat 5B, Gulberg III, Lahore |
| 3 | Muhammad Usman | `SP23-BSE-014` | muhammad.usman@example.com | Software Engineering | 3 | B | 0321-3456789 | House 7, Model Town, Multan |
| 4 | Fatima Noor | `SP23-BSE-015` | fatima.noor@example.com | Software Engineering | 3 | B | 0333-4567890 | House 22, Satellite Town, Rawalpindi |
| 5 | Hamza Tariq | `FA21-BEE-009` | hamza.tariq@example.com | Electrical Engineering | 7 | A | 0345-5678901 | House 3, Johar Town, Lahore |
| 6 | Zainab Riaz | `SP24-BCS-021` | zainab.riaz@example.com | Computer Science | 1 | C | 0311-6789012 | House 45, DHA Phase 5, Lahore |
| 7 | Bilal Ahmed | `SP24-BSE-008` | bilal.ahmed@example.com | Software Engineering | 2 | A | 0302-7890123 | Flat 9A, Askari Tower, Rawalpindi |
| 8 | Hira Shahid | `FA23-BIT-011` | hira.shahid@example.com | Information Technology | 4 | B | 0334-8901234 | House 18, University Town, Peshawar |
| 9 | Usman Ghani | `SP22-BBA-030` | usman.ghani@example.com | Business Administration | 6 | A | 0346-9012345 | Office 4, Blue Area, Islamabad |
| 10 | Maryam Javed | `FA24-BME-005` | maryam.javed@example.com | Mechanical Engineering | 2 | C | 0322-0123456 | House 27, Gulshan-e-Iqbal, Karachi |

These are fictional demonstration records saved through the Mongoose model (so all validation and normalization apply).

---

## 4. Verification queries

```powershell
# Count records and list roll numbers
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "db.students.countDocuments()"
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "db.students.find({}, { studentName: 1, rollNumber: 1, department: 1, semester: 1, _id: 0 }).forEach(printjson)"

# Check indexes (unique roll number)
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "JSON.stringify(db.students.getIndexes())"

# Check a full document contains all eight fields
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "db.students.findOne({ rollNumber: 'FA22-BCS-001' })"

# Check no record is missing a required field (returns 0)
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval 'const f=["studentName","rollNumber","email","department","semester","section","contactNumber","address"]; db.students.countDocuments({ $or: f.map(k => ({ [k]: { $exists: false } })) })'
```

Or from the API:

```powershell
curl.exe -s http://localhost:5000/api/students
```

> If you want to reset the demo database, drop the database manually (for example `mongosh ... --eval "db.dropDatabase()"`) and run `npm run seed` again. **Only do this on a database you own** — never drop a database containing real user data.

---

## 5. Test database

`npm test` in `server/` uses a separate database named after your `MONGODB_URI` database with the suffix `_test` (or `MONGODB_URI_TEST` if set). Tests drop that test database when finished, so development/demo data is never modified by running tests.
