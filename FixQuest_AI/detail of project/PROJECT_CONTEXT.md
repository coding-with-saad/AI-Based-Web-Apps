# FixQuest AI — Persistent Project Context

## Product
FixQuest AI is a full-stack web platform for household users to manage appliances, get AI-assisted symptom troubleshooting, review diagnosis/repair history, plan maintenance, track warranties, and browse technician/service information. Initial categories: air conditioners, refrigerators, washing machines, and common household electronics.

## MVP modules
1. Registration/login/profile.
2. Appliance inventory CRUD.
3. AI symptom diagnosis.
4. Diagnosis history and feedback.
5. Maintenance planner/in-app due indicators.
6. Warranty tracking.
7. Informational technician directory.
8. Admin dashboard and protected management.

Future only unless explicitly approved: technician booking/marketplace, payments, spare-parts commerce, image diagnosis, multilingual support, advanced analytics.

## Stack
Frontend: React + Vite + TypeScript, Tailwind CSS, React Router, centralized typed API client.
Backend: Python + FastAPI + Pydantic + PyMongo.
Database: MongoDB Atlas; configurable DB name (default `fixquest_ai`).
Auth: JWT with secure password hashing (prefer Argon2id).
Tests: pytest, Vitest/React Testing Library, API integration tests.
Deployment target: Vercel frontend, Render backend, MongoDB Atlas.

## Collections / data rules
Likely collections: users, appliances, diagnoses, maintenance_tasks, warranties, technicians, feedback, audit_logs. Every user-owned record must carry an owner/user ID. Every user-scoped read/update/delete query must filter by authenticated owner ID. Normalize email and enforce a unique index. Create indexes idempotently. Validate ObjectIds. Store timestamps in UTC. Never drop collections or modify production data in tests. Preserve historical diagnoses if an appliance is deleted (use snapshot/reference strategy).

## AI contract and safety
Response fields: `summary`, `possible_causes` (title, explanation, likelihood_label), `safe_checks`, `urgency` (`low|medium|high|emergency`), `safety_warnings`, `recommended_next_steps`, `professional_help_recommended`, `disclaimer`.
AI is advisory, not a confirmed diagnosis. AI keys stay on backend. Use provider abstraction, timeout, bounded retries, strict schema validation, and graceful failure. Deterministic safety screening overrides normal advice for smoke, sparks, burning smell, electric shock, gas smell, severe overheating, etc. Never advise opening electrical panels, touching wiring, bypassing safety devices, handling refrigerants, working on gas lines, or risky repairs. If dangerous, advise keeping distance, stopping use only if safe, and contacting qualified/emergency help as appropriate. Never fabricate AI output when provider is unavailable. Treat user symptom text as untrusted input. Unreviewed feedback must never auto-retrain the model.

## UI direction
Polished, modern, trustworthy home-maintenance SaaS. Calm neutral surfaces, deep ink text, green/teal accent, generous whitespace, strong type hierarchy, consistent spacing/radii, restrained shadows/borders. Responsive mobile-first layouts, purposeful icons, accessible focus/contrast, reduced motion. Avoid clutter, generic admin-template appearance, excessive gradients/glass effects, oversized headings, and fake controls. Include loading, empty, error, success states. Every visible action must work or be clearly disabled.

## Security / reliability
Never commit `.env`, API keys, JWT secrets, database credentials, tokens, or user data. `.env.example` contains placeholders only. No secrets in Vite/client bundle. Backend enforces authorization; frontend guards are not security. Validate inputs, bound pagination, use safe update filters, handle duplicate keys, avoid sensitive logs. No destructive operations. No false claims about notifications, technician verification/availability, bookings, prices, or deployment.

## Workflow
Inspect → plan → implement only requested phase → run relevant checks → fix → report. Do not claim tests passed unless actually run. If credentials/services are missing, document and test failure behavior. Preserve existing working code. Do not install unnecessary dependencies or perform broad rewrites.
