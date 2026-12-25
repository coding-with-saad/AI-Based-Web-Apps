# FixQuest AI

**An AI-Powered Home Appliance Troubleshooting and Maintenance Management Platform**

FixQuest AI is a full-stack web application designed to help users manage household appliances, understand common appliance problems, receive AI-assisted troubleshooting suggestions, and organize repair and maintenance records.

> **Important:** FixQuest AI provides informational guidance only. It does not replace a qualified technician, a manufacturer's service manual, or professional inspection. Users should not attempt electrical, gas, refrigerant, or other hazardous repairs based solely on AI-generated suggestions.

> **Project status (Phase 8 — Testing & Security):** Implemented and verified locally (backend 313 tests, frontend 119 tests across 19 files, typecheck and production build passing). The target architecture is Firebase Authentication + Cloud Firestore behind FastAPI; MongoDB and legacy JWT remain as reversible defaults until the production cutover. **No deployment, commit, or production data migration has been performed.**
>
> Handover documentation: [Project completion](docs/PROJECT_COMPLETION_REPORT.md) · [Architecture](docs/SYSTEM_ARCHITECTURE.md) · [Environment setup](docs/ENVIRONMENT_SETUP_GUIDE.md) · [Deployment](docs/DEPLOYMENT_GUIDE.md) · [Final test report](docs/FINAL_TEST_REPORT.md) · [Phase 8 testing & security report](docs/phase8-testing-security-report.md) · [Known issues](docs/KNOWN_ISSUES.md) · [User guide](docs/USER_GUIDE.md) · [Admin guide](docs/ADMIN_GUIDE.md) · [Demo guide](docs/DEMO_GUIDE.md) · [Migration tracker](docs/firebase-migration.md).

## 1. Project Goals

- Help users record and manage household appliances.
- Let users describe appliance symptoms in everyday language.
- Use an external AI API to generate structured troubleshooting suggestions.
- Display possible causes, safe preliminary checks, urgency, and recommended next steps.
- Save diagnosis and repair history.
- Schedule and track routine maintenance.
- Keep warranty details and service information organized.
- Provide administrative tools for managing platform data.

## 2. Initial Appliance Categories

The initial version will focus on:

- Air conditioners
- Refrigerators
- Washing machines
- Common household electronics

The application will be designed so additional categories can be introduced later.

## 3. Planned Features

### User Features

- User registration and login
- User profile management
- Appliance inventory (Create, Read, Update, Delete)
- AI-assisted symptom diagnosis
- Diagnosis history
- Repair records and notes
- Maintenance planner and due dates
- Warranty information
- Technician directory / service information

### Admin Features

- Admin authentication and protected dashboard
- User and appliance-category management
- Management of curated troubleshooting content
- Basic usage and diagnosis statistics

## 4. Technology Stack

| Layer            | Technology                                |
| ---------------- | ----------------------------------------- |
| Frontend         | React.js + Vite                           |
| Styling          | Tailwind CSS                              |
| Language         | TypeScript                                |
| Routing          | React Router                              |
| HTTP Client      | Fetch API (typed client)                  |
| Backend          | Python + FastAPI                          |
| Database         | Cloud Firestore (MongoDB rollback path)   |
| Data Access      | Firebase Admin SDK (PyMongo for rollback)  |
| Validation       | Pydantic                                  |
| Authentication   | Firebase Authentication (legacy JWT rollback) |
| AI               | OpenAI-compatible provider, server-side   |
| API Testing      | Postman                                   |
| Version Control  | Git + GitHub                              |
| Frontend Hosting | Vercel                                    |
| Backend Hosting  | Render                                    |

## 5. High-Level Architecture

```text
Browser (React + Vite on Vercel)
   |  Firebase ID token              HTTPS REST API
   v                                      v
Firebase Authentication  <----  Python FastAPI Backend (Render)
                                      |            |
                                      v            v
                              Cloud Firestore   External AI API
                              (Admin SDK)       (server-side key)
```

The frontend never calls Firestore or the AI provider directly. FastAPI is the only data gateway and enforces authorization; `firestore.rules` denies direct client access. API credentials, the service-account JSON, and database connection strings live only in backend environment variables.

## 6. AI Diagnosis Workflow

1. The user selects an appliance category or an appliance from their inventory.
2. The user describes the symptoms.
3. The frontend sends the request to the FastAPI backend.
4. The backend validates the input and checks the user's access.
5. The backend sends relevant context to the configured AI provider.
6. The AI provider returns a structured response.
7. The backend validates and stores the diagnosis.
8. The frontend displays possible causes, safe checks, warnings, and next steps.

AI responses will be treated as suggestions, not confirmed diagnoses. The application will prioritize safety and recommend professional assistance for hazardous or uncertain cases.

## 7. Proposed Repository Structure

```text
FixQuest-AI/
|
|-- frontend/
|   |-- public/
|   |-- src/
|   |   |-- assets/
|   |   |-- components/
|   |   |-- pages/
|   |   |-- services/
|   |   |-- hooks/
|   |   |-- context/
|   |   |-- App.jsx
|   |   `-- main.jsx
|   `-- package.json
|
|-- backend/
|   |-- app/
|   |   |-- routes/
|   |   |-- models/
|   |   |-- schemas/
|   |   |-- services/
|   |   |-- ai/
|   |   |-- database.py
|   |   `-- main.py
|   |-- tests/
|   `-- requirements.txt
|
|-- docs/
|-- .gitignore
`-- README.md
```

The structure may be adjusted as implementation progresses.

## 8. Local Development Setup

### Prerequisites

Install the following tools:

- Node.js (LTS version recommended)
- Python 3.13
- Git
- Optional: Firebase project (target architecture: Authentication + Firestore)
- Optional: MongoDB Atlas/local MongoDB (rollback backend)
- Optional: AI provider key (live AI answers)
- VS Code (recommended)

### Clone the repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd FixQuest-AI
```

### Frontend setup

```bash
cd frontend
npm install
npm run dev
```

Vite will print the local development URL in the terminal.

### Backend setup

Open a separate terminal:

```powershell
cd backend

python -m venv .venv
.\.venv\Scripts\Activate.ps1

python -m pip install --upgrade pip
pip install -r requirements.txt
```

Create a `backend/.env` file using the environment variable names listed below. Do not commit this file.

Start the API:

```powershell
uvicorn app.main:app --reload
```

The API documentation will normally be available at:

- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

## 9. Environment Variables

Copy the templates and fill in local values:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

`backend/.env.example` and `frontend/.env.example` are the authoritative, current variable lists (auth mode, Firebase values, data backend, rate limits, AI provider, CORS). See `docs/ENVIRONMENT_SETUP_GUIDE.md` for what each variable does.

**Security rules:**

- Never commit `.env` files.
- Never put AI API keys in frontend code.
- Never publish database credentials or JWT secrets.
- Use separate development and production credentials.
- Restrict database access and configure allowed frontend origins.

## 10. Planned API Areas

The backend is expected to expose REST endpoints similar to:

| Area        | Example endpoint              | Purpose                       |
| ----------- | ----------------------------- | ----------------------------- |
| Health      | `GET /api/health`             | Check API status              |
| Auth        | `POST /api/auth/register`     | Register a user               |
| Auth        | `POST /api/auth/login`        | Authenticate a user           |
| Appliances  | `GET /api/appliances`         | List user's appliances        |
| Appliances  | `POST /api/appliances`        | Add an appliance              |
| Appliances  | `GET /api/appliances/{id}`    | Get appliance details         |
| Appliances  | `PUT /api/appliances/{id}`    | Update an appliance           |
| Appliances  | `DELETE /api/appliances/{id}` | Delete an appliance           |
| Diagnosis   | `POST /api/diagnoses`         | Request AI-assisted diagnosis |
| Diagnosis   | `GET /api/diagnoses`          | View diagnosis history        |
| Maintenance | `/api/maintenance`            | Manage maintenance tasks      |
| Repairs     | `/api/repairs`                | Manage repair records         |

These are planned endpoints and will be implemented in stages.

## 11. Development Roadmap

| Phase | Work                                                            |
| ----- | --------------------------------------------------------------- |
| 1     | Environment setup, repository, requirements, and initial design |
| 2     | React frontend foundation and responsive UI                     |
| 3     | FastAPI backend and MongoDB integration                         |
| 4     | Authentication and appliance CRUD                               |
| 5     | External AI API integration and diagnosis history               |
| 6     | Maintenance planner, warranty, and repair records               |
| 7     | Admin dashboard and technician directory                        |
| 8     | Integration, testing, security, and bug fixing                  |
| 9     | Deployment and project documentation                            |

## 12. Deployment Plan

- **Frontend:** Vercel
- **Backend:** Render
- **Database:** MongoDB Atlas

Production environment variables must be configured in the hosting provider's dashboard. The frontend's production API base URL must point to the deployed backend. CORS must allow the deployed frontend domain.

See `docs/deployment.md` for the complete Render/Vercel/Atlas setup, environment variable reference, health checks, backup guidance, release checklist, demo script, and known limitations. **No deployment has been performed or verified from this repository.**

Free hosting plans may have resource limits or backend cold starts. Deployment configuration is documented but remains unverified until actually deployed.

## 13. Testing Plan

- Test registration, login, and authorization.
- Test appliance CRUD operations.
- Test valid, invalid, empty, and unusually long symptom descriptions.
- Test AI API failures, timeouts, malformed responses, and rate limits.
- Verify diagnosis records belong only to the authenticated user.
- Test maintenance task creation, updates, and completion.
- Test responsive layouts on desktop and mobile.
- Verify that secrets are not exposed in frontend bundles or Git history.

## 14. Current Project Status

**Status:** Implemented locally through Phase 8 (Testing & Security); deployment/release documentation is prepared. Not deployed, and the migration is not applied to real data.

The backend, frontend, tests, security audit, and deployment documentation are in place. Production deployment, live Atlas/Firebase verification, and any custom domain setup remain unperformed and must not be claimed until actually completed and verified.

## 15. Future Enhancements

- Image-assisted appliance inspection
- Technician booking and service-provider marketplace
- Spare-parts information
- More appliance categories
- Email or push maintenance reminders
- Multilingual support
- Improved troubleshooting using verified manuals and curated knowledge sources

---

## Project Disclaimer

FixQuest AI is an educational software project that provides informational troubleshooting assistance. AI-generated results may be inaccurate. The application is not a substitute for professional diagnosis, manufacturer instructions, or qualified repair services. Hazardous repairs must be handled by qualified professionals.
