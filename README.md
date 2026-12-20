# FirstGear 360 — Driving School Management System

A unified full-stack platform built for the **Odoo Hackathon** to replace WhatsApp threads, paper folders, and whiteboard timetables with one operational backbone—taking a learner from their first enquiry call to driving away with a licence.

---

## Problem Statement: FirstGear Driving School

FirstGear trains **~120 new learners a month** with **12 dual-control cars**, **6 scooters**, and **10 instructors** across four courses:

| Course | Fee | Details |
|---|---|---|
| **Two-Wheeler** | ₹3,500 | 10 riding lessons (30 min) on a scooter + road signs class |
| **Car Learner** | ₹7,500 | 20 driving lessons (45 min) in a dual-control car, home pick-up, theory classes & 4 simulator sessions |
| **Car + Licence** | ₹10,500 | Everything in Car Learner + licence forms, RTO test booking & school car on test day |
| **Refresher** | ₹700 / lesson | 1-hour lesson for licence holders |

### Core Workflows & Operational Goals

1. **Enquiries & One-Time Enrollment** — Capture calls, walk-ins, and trial lessons; convert smoothly into courses with one-time ID/address/photo collection, mobile e-signature, and searchable learner history.
2. **Smart Scheduling (6 AM – 8 PM)** — Conflict-free booking for 45-min car and 30-min scooter slots across morning/evening shifts, home pick-up & woman-instructor preferences, day-before reminders, automatic lesson countdowns (with <3 hr late-cancellation rules), and extra-lesson billing (e.g., ₹450/lesson).
3. **Learner Progress & Practice Tests** — Mobile lesson logs (skills practised & ratings) visible to assigned instructors and the learner, plus mobile road-sign practice tests to flag test readiness.
4. **RTO Licence Pipeline** — Track every learner from document collection through the mandatory 30-day learner-to-test wait and 6-month learner's licence expiry, assign the practised car on test day, and handle re-tests or post-pass reviews/upsells.
5. **Fleet, Breakdowns & Fines** — Centralize vehicle papers, servicing, insurance reminders, and fuel logs; handle 6:15 AM breakdowns with instant lesson reassignment and trace traffic fines to the active driver.
6. **GST Billing & Owner Analytics** — Split-payment tracking (cash, card, UPI), GST invoices separating government licence fees from school fees, instructor hour payouts, and live metrics (revenue per course, vehicle cost, first-try pass rate, enquiry-to-enrollment conversion).

---

## Tech Stack

- **Frontend (`client/`):** React 19, Vite, React Router DOM, Tailwind CSS v4, Axios (single-flight JWT refresh), Lucide React
- **Backend (`server/`):** Node.js, Express 5 (ESM), Prisma ORM `7.10.1` (`@prisma/adapter-mariadb`), MySQL, Zod (`422` validation), JWT (`15m` access + `7d` rotating `HttpOnly` refresh cookie), Passport Google OAuth, Helmet, CORS, `express-rate-limit`, Pino
- **AI Guidance:** `AGENTS.md`, `design.md`, and 10 project-local skills in `.agents/skills/`

---

## Quickstart

### 1. Clone & install dependencies

```bash
git clone https://github.com/gowtham-code-space/first-gear-360.git
cd first-gear-360
npm run install:all
```

### 2. Configure environment variables

```bash
cp .env.example .env
cp client/.env.example client/.env
```

Configure the backend with `DATABASE_URL`, distinct JWT secrets of at least 32 characters, and Google OAuth credentials. Set `DB_ENABLED=true` for database-backed routes. The application first reads `server/.env` and then fills missing values from the root `.env`.

### 3. Prepare the backend database

Use a dedicated MySQL 8.0.16+ or TiDB database for FirstGear. For TiDB Cloud, set `DATABASE_TLS=true` and include `sslaccept=strict` in the connection URL for Prisma CLI commands. Set `DATABASE_CA_PATH` only when supplying a trusted CA certificate.

```bash
npm --prefix server run db:check
npm --prefix server run db:bootstrap
npm run prisma:validate
npm run prisma:generate
```

`db:bootstrap` applies the canonical SQL dump and the backend support tables to the selected database. It rejects unrelated tables and checks the columns of an existing baseline before adding missing objects. It preserves the existing FirstGear records. The optional `--create-database` flag creates only `firstgear360`. The bootstrap requires CHECK enforcement for a new TiDB baseline and leaves cluster-wide settings untouched. Prisma mirrors the database schema. Use the SQL bootstrap for the generated column, foreign keys, checks, and views.

To pre-provision an Owner before opening signup, set `SEED_ADMIN_EMAIL` to their Google email and run the seed once. Staff require an active membership and sign in via `GET /api/v1/auth/google`.

```bash
npm run prisma:seed
npm run dev:server
```

The auth callback uses `CLIENT_URL`. The school API can be tested independently with a Bearer token. The signed-in Owner and Learner portals use the school API.

The Vite client sends password and refresh requests through its same-origin `/api` proxy by default. For a separate Google OAuth origin, set `VITE_GOOGLE_OAUTH_BASE_URL` to the API base on the host registered for `GOOGLE_CALLBACK_URL`. Provisioned accounts sign in with Google under their assigned portal. Existing passwords continue to work, and public password signup creates Learner accounts.

After a database reset, use **Sign up → Owner → Sign up with Google** with any verified Google account to create the first Owner. This option is available while the school has zero Owner memberships.

### 4. Server API

Paths below use the `/api/v1` prefix. List routes accept `limit` (1–100) and an `after` cursor from `nextAfter`. Searchable lists also accept `q` (2–100 characters). IDs and decimal amounts are JSON strings. Workflow POSTs require an `Idempotency-Key`. A retry with the same key and payload returns the stored result. A changed payload with the same key returns `409`.

| Area | Routes |
|---|---|
| Membership | `/users`, `/users/:id/membership`, `/roles`, `/permissions`, `/learners/:id/account` |
| Admissions | `/courses`, `/enquiries`, `/learners`, `/learners/:id/verify-eligibility`, `/enrollments`, `/enrollments/:id/documents`, `/learner-documents/:id/review`, `/enrollments/:id/activate` |
| Calendar | `/operating-hours`, `/instructors`, `/instructor-shifts`, `/instructor-leaves`, `/instructor-attendance`, `/lessons`, `/lessons/:id/reschedule`, `/lessons/:id/status` |
| Learning | `/assessments`, `/lessons/:id/assessments`, `/practice-tests`, `/questions`, `/practice-tests/:id/attempts`, `/practice-attempts/:id/questions`, `/practice-attempts/:id/submit` |
| Licensing | `/licences`, `/enrollments/:id/licence`, `/licences/:id/documents`, `/licences/:id/issue-learner-licence`, `/licences/:id/tests`, `/rto-tests/:id/result`, `/licences/:id/complete` |
| Fleet | `/vehicles`, `/vehicles/:id/documents`, `/vehicles/:id/breakdowns`, `/breakdown-lessons/:id/reassign`, `/vehicles/:id/maintenance`, `/maintenance/:id/status`, `/vehicles/:id/usage`, `/traffic-fines/:id/review` |
| Finance | `/invoices`, `/invoices/:id/status`, `/invoices/:id/payments`, `/expenses`, `/payroll`, `/payroll/:id/settle`, `/reports/overview` |
| Notifications | `/notifications`, `/notifications/preview`, `/notifications/:id/read`, `/notification-preferences` |

The backend records private document references, simulated payments and licence activity, and simulated reminder delivery. Search has a separate authenticated rate limit. Browser input debouncing stays a client concern. The single-process rate limiter uses memory, and rate-limited responses include retry information.

#### Learner portal and private files

- `GET /learner/courses` lists the signed-in learner's active and completed courses. `GET /learner/practice-tests` lists available tests from their enrolled curriculum and tests they previously attempted. Attempt history belongs to the learner.
- The Learner booking form loads available slots from `GET /lesson-slots` for a school-local date, enrolment, and instructor. Confirming through `POST /lessons` rechecks the slot and lesson credits before saving. Instructor feedback requires a completed lesson with that instructor on the selected enrolment.
- Learner search uses `GET /learner/search?q=...` after 300 ms of idle input and starts at two characters. `GET /learner/policy` provides the school’s cancellation and extra-lesson terms. Learners can reschedule their own lessons with `POST /lessons/:id/reschedule` and request a school-priced extra-lesson invoice with `POST /enrollments/:id/extra-lessons`. The credit is available after a staff member records full payment in the existing simulated finance workflow.
- `GET /auth/membership` returns the active school, timezone, role codes, and granted permissions. Learners can list their own profiles, enrolments, licences, and test bookings. `GET /lesson-resources` returns booking choices, `POST /lessons` books a lesson against the learner's enrolment, and `POST /lessons/:id/status` with `{"action":"cancel"}` applies the school’s learner cancellation policy. The same status endpoint supports the staff lesson start and completion steps. `GET /enrollments/:id/lesson-credits` returns granted, consumed, reserved, and available credits.
- Upload a PDF, PNG, or JPEG by sending the file bytes as the request body to `POST /enrollments/:id/documents/upload` or `POST /vehicles/:id/documents/upload`. Supply the matching `Content-Type`, `Idempotency-Key`, and URL parameters `file_name` and `document_type`. Files are limited to 2 MiB. Use `GET /learner-documents/:id/file` or `GET /vehicle-documents/:id/file` to download the private attachment. Admissions staff still verify learner documents using the review endpoint.
- Administrators can edit unused questions at `POST /questions/:id/edit` and edit test metadata at `POST /practice-tests/:id/edit`. Once a test has an attempt, its questions, time limit, and pass threshold stay fixed. `GET /practice-attempts/:id/review` returns saved answers after submission. `POST /feedback/:id/review` applies the authorized feedback review transition.
- `GET /dashboard/overview` returns only the queues allowed by the member’s role and record access. `GET /reports/activity?from=YYYY-MM-DD&to=YYYY-MM-DD` returns monthly revenue and expenses, course enrolments, instructor minutes, and vehicle usage and costs for up to 366 days.

#### Owner portal

- The Owner workspace reads records from the authenticated school API. Global search uses the Owner-only `GET /owner/search?q=...` endpoint, and Reports uses the date-filtered activity endpoint.
- Owner forms use the existing enrolment, document, licensing, finance, fleet, and membership commands. Record the simulated licence and payment steps in order. Invoice issue and payment, payroll settlement, document reviews, and membership updates are separate actions.

### 5. Verify

```bash
npm run test:server
npm run skills:restore
```

With `RUN_TIDB_TESTS=true`, the school test also exercises the configured database. It rolls back its temporary records.
