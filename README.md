# FirstGear 360 — Driving School Management System

A unified full-stack platform built for the **Odoo Hackathon** to replace WhatsApp threads, paper folders, and whiteboard timetables with one operational backbone—taking a learner from their first enquiry call to driving away with a licence.

---

## Problem Statement: FirstGear Driving School (Pune)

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
3. **Learner Progress & Practice Tests** — Mobile lesson logs (skills practised & ratings) visible to any instructor and paying parents, plus mobile road-sign practice tests to flag test readiness.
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

Update `.env` with your `DATABASE_URL` (MySQL 8+ / MariaDB 10.5+), `DB_ENABLED=true` when your database is ready (or keep `DB_ENABLED=false` to run the API without DB), JWT secrets (`>= 32` chars), and Google OAuth credentials.

### 3. Prepare Prisma & run dev servers

```bash
npm run prisma:generate
npx --prefix server prisma db push
npm run prisma:seed
```

Start backend and frontend in separate terminals:

```bash
npm run dev:server   # http://localhost:5000 (health: /api/health)
npm run dev:client   # http://localhost:5173
```

### 4. Verify & restore skills

```bash
npm run test:server
npm run build:client
npm run skills:restore
```
