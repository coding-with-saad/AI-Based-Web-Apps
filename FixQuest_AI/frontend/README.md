# FixQuest AI — Frontend

React + Vite + TypeScript + Tailwind CSS. The application shell, design system,
typed API client, authentication/onboarding flows, protected routing, profile,
logout, live dashboard summary, appliance inventory CRUD/detail views, the
diagnosis flow (guided request, validated result, history, and feedback), the
maintenance planner, warranty tracking, the informational technician directory,
and the protected admin dashboard are implemented. The dashboard reads real
owner-scoped counts and recent records.

## Commands

Run from `frontend/`:

```powershell
npm install
npm run dev        # Vite dev server on http://localhost:5173
npm run build      # TypeScript project check + production build to dist/
npm run preview    # Preview the production build
npm run typecheck  # TypeScript only
npm run test       # Vitest + React Testing Library
npm run test:e2e   # Real browser E2E against running backend + frontend
```

### Browser E2E

`e2e/phase20-journey.mjs` drives a real browser through registration, the
dashboard, appliances, a safety-only diagnosis, history, feedback, maintenance,
warranties, the technician directory, and the admin panels. It fails on browser
console errors, uncaught page errors, or failed network requests.

Prerequisites:

1. Backend running with a disposable MongoDB database, with CORS allowing the
   frontend origin.
2. Frontend dev server running and pointed at that backend, for example:

   ```powershell
   $env:VITE_API_BASE_URL = "http://127.0.0.1:8000/api"
   npm run dev -- --host 127.0.0.1
   ```

3. `playwright-core` uses an installed browser; it does not download one.

   ```powershell
   $env:E2E_BASE_URL = "http://127.0.0.1:5173"
   $env:E2E_BROWSER_PATH = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
   $env:E2E_ADMIN_EMAIL = "existing-admin@example.com"
   $env:E2E_ADMIN_PASSWORD = "existing-admin-password"
   npm run test:e2e
   ```

The admin step is skipped when the admin environment variables are absent. E2E
accounts use unique emails in the configured disposable database; do not point
these scripts at production.

## Configuration

Copy `.env.example` to `.env` when overriding the API base URL:

```text
VITE_API_BASE_URL=http://127.0.0.1:8000/api
```

Only public values belong in `VITE_*` variables. The bundle contains no JWT,
database, AI-provider, or other server secrets. Access tokens are kept in memory
by `src/lib/api/client.ts`, not in `localStorage`.

For Vercel deployment (Root Directory, build/output settings, the
`VITE_API_BASE_URL` build-time value, and the SPA rewrite in `vercel.json`), see
`../docs/deployment.md`. No deployment is performed or claimed by the repository
itself.

## Routes

Public shell:

- `/` — landing page
- `/login`, `/register` — real login and registration forms; authenticated users
  are redirected to `/app`

Workspace shell (requires authentication):

- `/app` — dashboard with real appliance, upcoming-maintenance, warranty, and diagnosis counts plus recent records and a first-run empty state
- `/app/appliances` — appliance inventory: search, category/status filters, bounded pagination, create/edit dialog, retire/restore
- `/app/appliances/:id` — appliance detail with full record fields, edit, retire/restore, and history-effect confirmation
- `/app/diagnoses` — diagnosis history with urgency/appliance filters and bounded pagination
- `/app/diagnoses/new` — guided two-step flow (appliance/category, then symptoms) with examples, analyzing state, and honest AI-unavailable errors
- `/app/diagnoses/:id` — saved result with prominent safety/urgency hierarchy, possibility language, disclaimer, and one-time feedback
- `/app/maintenance` — date-only due dates, server due indicators, summary counts, create/edit, complete, skip, and reopen
- `/app/warranties` — coverage list, appliance/coverage-window filters, derived status badges, create/edit
- `/app/warranties/:id` — full coverage detail, document metadata, linked appliance, and edit
- `/app/technicians` — published directory with category/area search, pagination, data-backed verification labels, demo warnings, and direct contact links; no booking
- `/app/profile` — display-name and password form, session summary, sign-out
- `/app/admin` — admin-only dashboard with real count aggregates, minimal user management, feedback review, technician management, and audit context (backend still authorizes every admin request)

Any other path renders the not-found screen. Protected routes redirect anonymous
users to `/login` and return them to the requested `/app` path after sign-in.
Non-admin users see an explicit forbidden screen at `/app/admin`; other users do
not see the Admin navigation item.

## Authentication & session handling

- `AuthProvider` (`src/lib/auth/AuthContext.tsx`) loads the current user from
  `GET /v1/auth/me`, exposes login/register/logout/profile updates, and drives
  route guards in `src/components/auth/RouteGuards.tsx`.
- Login and registration use inline field validation, password visibility
  toggles, submitting/disabled states, backend field errors, and success toasts.
- The access token is held **in memory only** by `tokenStore` in
  `src/lib/api/client.ts`. It is never written to `localStorage` or
  `sessionStorage`, so a full page reload signs the user out.
- There is no refresh-token endpoint and no HttpOnly-cookie/CSRF flow on the
  backend yet. HttpOnly cookies were therefore not implemented; the current
  in-memory bearer-token approach is the documented, safer available option.
  Adding cookie auth requires coordinated backend changes (refresh/session
  endpoints, CSRF protection, CORS credentials).
- Authenticated `401` responses are normalized by a single global handler: the
  token and user state are cleared, an expired-session toast is shown once, and
  protected routes redirect to `/login`. Login/register requests opt out of this
  handler so bad credentials display as a form error instead.
- Logout clears the in-memory token and user state immediately; the backend
  currently has no server-side token revocation endpoint, so the access token
  would remain valid until its own expiry if it had been captured.

## Design system

- Tokens live in `src/index.css` (`@theme`): canvas/surface/ink/muted/line,
  teal brand palette, semantic success/warning/danger/info, radii, restrained
  shadows, and motion.
- Mobile-first responsive shell: persistent sidebar on large screens, accessible
  drawer navigation on small screens, sticky topbar, skip link.
- Reusable primitives under `src/components/ui/`: Button, Input, Select,
  Textarea, FormField, PasswordInput, Card/StatCard, Badge, Alert, Dialog,
  Skeleton/EmptyState, and Toast provider.
- Visible focus outlines, reduced-motion support, labeled controls, live-region
  toasts, and an error boundary are included.
- Every visible control is functional. No fake metrics or sample providers are
  shown; fictional technician demo entries come from the server and are labeled.

## Dates and timezones

- API `date` fields (maintenance due dates, warranty coverage dates) are shown as
  calendar dates without timezone shifting.
- API `datetime` values are UTC on the server and are formatted in the browser's
  local timezone with a short timezone label.
- Server-computed due and warranty indicators are displayed as provided; the UI
  does not invent notification delivery.

## API client

`src/lib/api/client.ts` centralizes base URL, JSON encoding, query strings,
bearer-token attachment, timeouts, 204 handling, and normalized `ApiError`
objects. `src/lib/api/endpoints.ts` exposes typed module helpers matching the
backend contract. It does not fabricate responses.

## Tests

Vitest covers the API client (query/body/auth/error behavior, 401 handling),
design-system primitives (button states, accessible form wiring, empty states),
toast announcements, mobile navigation, route guards (anonymous redirect,
member/admin access, not-found), authentication flows (validation, login,
failed credentials, password visibility, registration, logout, expired session,
role-aware navigation), dashboard summary states (real cross-module counts,
first-run empty state, retryable errors), appliance inventory flows (listing,
filters, validation, create, edit, detail, retire, error/retry), diagnosis
flows (history list and filters, guided request validation, analyzing state,
honest `AI_UNAVAILABLE` error with no fabricated result, emergency safety
hierarchy, validated result sections, feedback, and load error/retry), and
maintenance/warranty flows (server-derived due/status display, date-only
formatting, create/edit validation, complete/skip/reopen actions, detail and
document metadata, empty/error/retry states), technician directory flows
(published-only entries, category/area filters, verification/demo labels,
contact links, no booking language, API failure/retry), and admin flows (real
stats, non-admin forbidden guard without admin API calls, user/feedback/
technician actions, audit context, and API failure/retry).
