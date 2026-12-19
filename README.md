# Odoo Hackathon Day 0 Starter

Reusable, production-minded full-stack modular monolith starter for the Odoo ERP hackathon.

This repository provides the Day 0 foundation—authentication, RBAC, MySQL + Prisma, rate limiting, Zod validation, structured logging, React + Vite + Tailwind v4 client, and project-local AI coding skills—without premature ERP business modules.

---

## Architecture

Backend follows a modular monolith flow:

```text
Route -> Middleware -> Controller -> Service -> Repository -> Database
```

- **Frontend (`client/`):** React, Vite, React Router DOM, Tailwind CSS v4 (`@theme` tokens in `client/src/index.css` from `design.md`), Axios with single-flight refresh interceptor, `AuthContext`, Lucide icons.
- **Backend (`server/`):** Express.js (ESM), Prisma ORM + MySQL, Zod validation (HTTP `422`), JWT (`15m` access in memory + `7d` refresh in `HttpOnly` cookie with rotation & family revocation), Passport Google OAuth, `express-rate-limit`, `helmet`, `cors`, `cookie-parser`, `pino` + `pino-http`.
- **AI Guidance & Skills:** `AGENTS.md` + copied project-local skills in `.agents/skills/` tracked via `skills-lock.json`.

---

## Prerequisites

- **Node.js** >= 20 (tested on Node 26)
- **npm** >= 10
- **MySQL** 8+ or MariaDB 10.5+ (local or hosted)
- Google OAuth 2.0 Client ID & Secret (for Passport Google OAuth)

---

## Teammate Quickstart

### 1. Clone and install dependencies

```bash
git clone <your-repo-url>
cd odoo-kochi2-config
npm run install:all
```

### 2. Configure environment variables

Copy the example environment templates (never commit real `.env` files):

```bash
cp .env.example .env
cp client/.env.example client/.env
```

Update `.env` with:
- Strong random 32+ character strings for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`
- Your Google OAuth credentials (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`)
- `DATABASE_URL` matching your MySQL instance (and set `DB_ENABLED=true` once ready)

### 3. Generate Prisma client, apply schema, and seed

```bash
npm run prisma:generate
npx --prefix server prisma db push
npm run prisma:seed
```

*(Once you begin feature development and want versioned SQL migrations, run `npm run prisma:migrate`.)*

### 4. Start development servers

In two terminals:

```bash
npm run dev:server
```

```bash
npm run dev:client
```

- Backend API: `http://localhost:5000` (`GET /api/health`, `GET /api/health/ready`)
- Frontend app: `http://localhost:5173`

---

## Environment Variables Reference

| Variable | Default / Example | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | Runtime mode (`development`, `test`, `production`) |
| `PORT` | `5000` | Express server port |
| `APP_NAME` | `odoo-hackathon-api` | Service name |
| `LOG_LEVEL` | `info` | Pino log verbosity |
| `CLIENT_URL` | `http://localhost:5173` | Frontend origin for OAuth redirect |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated allowed CORS origins |
| `DATABASE_URL` | `mysql://root:password@localhost:3306/odoo_hackathon` | MySQL connection string |
| `JWT_ACCESS_SECRET` | `>= 32 chars` | Secret for 15m access JWTs |
| `JWT_REFRESH_SECRET` | `>= 32 chars` | Separate secret for 7d refresh JWTs |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Access JWT lifetime |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | Refresh JWT & cookie lifetime |
| `COOKIE_NAME` | `refresh_token` | `HttpOnly` refresh cookie name |
| `COOKIE_DOMAIN` | *(empty)* | Optional cookie domain for deployments |
| `GOOGLE_CLIENT_ID` | Google OAuth ID | Passport Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth secret | Passport Google OAuth client secret |
| `GOOGLE_CALLBACK_URL` | `http://localhost:5000/api/v1/auth/google/callback` | Google OAuth callback URL |
| `RATE_LIMIT_WINDOW_MS` | `900000` | Rate limit window in ms (15 min) |
| `RATE_LIMIT_MAX` | `100` | Max requests per window for general `/api` routes |
| `AUTH_RATE_LIMIT_MAX` | `20` | Max requests per window for `/api/v1/auth` routes |
| `VITE_API_BASE_URL` | `http://localhost:5000/api/v1` | Frontend API base URL (`client/.env`) |

---

## Project-Local AI Skills

Ten skills are committed directly inside `.agents/skills/` (copied, not symlinked) and tracked in `skills-lock.json` so every teammate has identical agent guidance out of the box.

See [`AGENTS.md`](AGENTS.md) for how AI agents discover and apply them.

To verify, restore, or update skills using the Skills CLI:

```bash
# Restore skills from skills-lock.json (copy mode)
npx --yes skills install --frozen-lockfile

# List project-local skills
npx --yes skills list

# Update skills when intentionally upgrading
npx --yes skills update -p -y
```

---

## Verification & Testing

```bash
# Backend integration & middleware tests
npm run test:server

# Validate Prisma schema
npm run prisma:validate

# Build frontend production bundle
npm run build:client
```
