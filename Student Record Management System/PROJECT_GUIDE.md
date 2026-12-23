# Student Record Management System — Project Guide

A full-stack web application for managing university student records. An admin can add, view, search, update and delete student records, and the dashboard shows live statistics calculated from the real database.

---

## Technologies Used

### Frontend
| Technology | Purpose |
| --- | --- |
| **React.js (React 19)** | User interface built with functional components and hooks (`useState`, `useEffect`, `useMemo`, `useRef`) |
| **Vite** | Fast development server and production build tool |
| **JavaScript (ES6+)** | Application logic (JSX, async/await, modules) |
| **React Router** | Client-side routing (Dashboard, Add, View, Details, Edit pages) |
| **Bootstrap 5 + React Bootstrap** | Responsive layout, forms, tables, modals and buttons |
| **Bootstrap Icons** | Icons used across the UI |
| **Axios** | HTTP requests from the frontend to the Express API |
| **oxlint** | Code linting |

### Backend
| Technology | Purpose |
| --- | --- |
| **Node.js** | JavaScript runtime for the server |
| **Express.js** | REST API framework (routes, controllers, middleware) |
| **Mongoose** | MongoDB object modelling, schema validation and unique index |
| **dotenv** | Loads environment variables (port, database URL) from `.env` |
| **cors** | Allows the React frontend to call the API from another port |
| **node:test + node:assert** | Integration tests |

### Database
| Technology | Purpose |
| --- | --- |
| **MongoDB** | NoSQL database that stores the `students` collection |
| **MongoDB unique index** | Enforces that no two students can have the same roll number |

### Tools
- **Git / GitHub** — version control and source hosting
- **Postman** — API testing collection (`docs/postman/`)
- **npm** — package management
- **MongoDB Compass / `mongosh`** — inspecting the database (optional)

---

## Where This Project Can Be Used

- **Universities and colleges** — maintaining student records (personal details, department, semester, section, contact, address).
- **School / academy administration** — registering students and quickly searching them by name or roll number.
- **Admin office or registrar desk** — front-desk staff can add a new admission, find a student, correct details or remove a record after confirmation.
- **Web development course / lab assignment** — a complete example of a MERN-style stack using React, Express, MongoDB and REST APIs.
- **Practice or learning project** — demonstrates CRUD operations, form validation (client + server), error handling, loading/empty/error states, responsive design and API testing.
- **Base template for a larger management system** — the same structure can be extended with attendance, results, fees, courses, login/roles or reports.

---

## How to Run the Project (Commands)

> Prerequisites: **Node.js 18+**, **npm**, and **MongoDB** (local service or MongoDB Atlas). Run the backend and frontend in two separate terminals. Make sure `server/.env` exists with `PORT=5000` and a valid `MONGODB_URI` (copy from `server/.env.example` if needed).

### 1. Make sure MongoDB is running

```powershell
# Check the Windows MongoDB service
Get-Service -Name MongoDB

# Start it if it is stopped (run PowerShell as Administrator)
Start-Service -Name MongoDB

# Optional: test the connection
mongosh --eval "db.runCommand({ ping: 1 })"
```

### 2. Start the Backend (Terminal 1)

```bash
cd "D:\Web Project\Student Record Management System\server"
npm install          # first time only
npm run seed         # optional: inserts up to 10 demo students (never deletes existing data)
npm start            # runs on http://localhost:5000
```

> Use `npm start` for normal use. `npm run dev` starts with auto-restart (`node --watch`).

### 3. Start the Frontend (Terminal 2)

```bash
cd "D:\Web Project\Student Record Management System\client"
npm install          # first time only
npm run dev          # runs on http://localhost:5173
```

### 4. Open the App

Open this URL in your browser:

```text
http://localhost:5173
```

It redirects to the Dashboard. Backend API base URL: `http://localhost:5000/api/students`.

---

## Useful Commands (Optional)

### Stop the running servers
Press `Ctrl + C` in each terminal.

### If a port is busy (Windows PowerShell)

```powershell
# See which process is using port 5000 or 5173
Get-NetTCPConnection -State Listen -LocalPort 5000,5173 | Select-Object LocalPort, OwningProcess

# Stop that process (replace <PID> with the process id shown above)
taskkill /F /T /PID <PID>
```

### Backend tests and scripts

```bash
cd "D:\Web Project\Student Record Management System\server"
npm test             # 13 integration tests (uses a separate _test database)
npm run seed         # add demo students (idempotent)
```

### Frontend checks and production build

```bash
cd "D:\Web Project\Student Record Management System\client"
npm run lint         # code lint
npm run build        # production build in client/dist/
npm run preview      # preview the production build
```

### Database check

```powershell
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "db.students.countDocuments()"
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "JSON.stringify(db.students.getIndexes())"
```

---

## More Documentation

- `README.md` — complete project documentation (features, architecture, API, setup, troubleshooting)
- `docs/API_DOCUMENTATION.md` — API endpoints, request/response examples and error codes
- `docs/DATABASE_SETUP.md` — MongoDB setup, schema, demo data and verification queries
- `docs/FINAL_VERIFICATION.md` — actual test and verification results
- `docs/SCREENSHOTS.md` — screenshots and manual capture checklist
- `docs/postman/` — Postman collection and environment files
