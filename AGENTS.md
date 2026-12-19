# AGENTS.md

Shared project instructions, architecture boundaries, and
skill-orchestration guide for AI coding agents working in this
repository.

This file is the repository-level source of truth for engineering
conventions. It does not prescribe one rigid workflow for every task.
Agents must understand the actual request, inspect the current codebase,
select relevant skills, and adapt the workflow to the scope.

------------------------------------------------------------------------

## 1. Project purpose and working principles

This repository is the reusable full-stack foundation for the Odoo
hackathon project.

The goal is to build a reliable, maintainable application that solves
the selected problem statement. Do not add architecture or features
merely to demonstrate technologies.

Core principles:

-   Understand the user request and the existing implementation before
    changing code.
-   Prefer the smallest maintainable solution that satisfies the
    requirement.
-   Preserve existing working behaviour unless the task explicitly
    requires changing it.
-   Do not invent product requirements, user roles, workflows, data, or
    integrations.
-   Do not introduce dependencies, abstractions, services, or
    infrastructure without a concrete reason.
-   Keep implementation decisions consistent across frontend, backend,
    API contracts, and database.
-   Explain material assumptions and unresolved decisions instead of
    silently guessing.
-   Do not claim that code, tests, builds, or browser checks passed
    unless they were actually run and passed.

------------------------------------------------------------------------

## 2. Instruction precedence and conflict resolution

Apply instructions in this order:

1.  **Explicit user instructions and decisions for the current task.**
    These override defaults and previous assumptions.
2.  **This `AGENTS.md`** for repository-wide architecture, technology
    choices, constraints, and engineering conventions.
3.  **`design.md`** for frontend visual and interaction design. It is
    authoritative within the UI/design domain; it does not override
    backend, database, security, or other engineering decisions.
4.  **Relevant installed skill instructions** for the task being
    performed.
5.  **Existing codebase conventions**, where they do not conflict with
    the items above.
6.  **Framework defaults and general recommendations.**

When two instructions at the same level conflict, identify the conflict
and ask for clarification if it materially affects the result. Do not
silently choose a direction that changes an established project
decision.

### Skill compatibility with this repository

Skills provide specialist methods and recommendations. They do not
automatically change this repository's selected technology versions or
architecture.

Examples:

-   `prisma-orm-setup` must work with the repository's pinned Prisma
    version, **7.10.1**, and MySQL. Do not upgrade Prisma because a
    skill describes a newer version.
-   `database-design` must respect the selected MySQL database. Do not
    ask the user to choose a database that has already been chosen.
-   Frontend skills must follow `design.md`, including its tokens,
    typography, component patterns, motion, accessibility, and
    anti-generic rules.
-   Do not add Redis, caching infrastructure, Docker, Docker Compose, or
    PostgreSQL as a skill recommendation or default.

------------------------------------------------------------------------

## 3. Confirmed technology choices and exclusions

### Frontend

-   React
-   Vite
-   JavaScript ES modules
-   React Router DOM
-   Tailwind CSS v4
-   Axios
-   React Context API where shared client state is needed
-   Follow `design.md` for the icon system. It specifies Lucide-style
    stroke icons through Iconify; do not introduce a competing icon
    style.

### Backend

-   Node.js
-   Express.js
-   JavaScript ES modules
-   Prisma ORM **7.10.1**
-   MySQL
-   Zod
-   JWT authentication where required
-   Passport Google OAuth where required
-   `express-rate-limit`
-   Helmet
-   CORS
-   Cookie Parser
-   Pino and `pino-http` for structured application and HTTP logging
    where configured

### Explicitly excluded

-   **Redis is removed.**
-   **Caching is removed from the planned architecture.** Do not add
    cache-aside utilities, cache invalidation, Redis clients, cache
    middleware, or cache infrastructure.
-   **Docker and Docker Compose are removed.** Do not add container
    configuration or make Docker a setup prerequisite.
-   **PostgreSQL is not used.** The database is MySQL.
-   Do not reintroduce any excluded technology unless the user
    explicitly changes the decision.

### Database conventions

-   Use MySQL through Prisma.
-   Preserve the pinned Prisma version, 7.10.1, and check the installed
    package/configuration before proposing version-specific changes.
-   Model relationships, constraints, indexes, and transactions
    according to actual requirements.
-   Avoid speculative entities and premature schema complexity.
-   Treat database schema changes and migrations carefully; inspect the
    current schema and migration state before modifying them.

------------------------------------------------------------------------

## 4. Project architecture

The application uses a modular monolithic architecture unless a concrete
requirement justifies a change.

The intended backend responsibility flow is:

``` text
Route
  → Middleware
    → Controller
      → Service
        → Repository
          → MySQL through Prisma
```

Responsibilities:

-   **Routes:** declare endpoints and attach the appropriate middleware.
-   **Middleware:** handle cross-cutting concerns such as
    authentication, authorization, validation, rate limiting, and error
    handling.
-   **Controllers:** coordinate HTTP request/response handling. Keep
    business logic out of controllers.
-   **Services:** implement application and business rules.
-   **Repositories:** encapsulate database access where the module
    benefits from that separation.
-   **Prisma:** provide typed database access and schema modelling for
    MySQL.

Use the layers where they add clarity. Do not create empty or
pass-through abstractions solely to satisfy a diagram. Controllers must
not become a place for business logic or scattered direct database
access.

Keep API contracts explicit and consistent. Coordinate changes to an
endpoint with its frontend consumers.

### Backend feature folders

Keep current and new backend features in `server/src/feature/<feature-name>/`.
Use the same feature name in each of these five files.

- `<feature-name>.routes.js` declares endpoints and attaches middleware.
- `<feature-name>.controller.js` reads request data, calls services, and formats HTTP responses.
- `<feature-name>.validation.js` owns feature-level Zod schemas.
- `<feature-name>.model.js` owns feature-specific Prisma queries, projections, and persistence operations. It serves the repository role in the responsibility flow above.
- `<feature-name>.service.js` owns business rules, authorization tied to records, and transaction orchestration.

Keep the shared Prisma schema in `server/prisma/schema.prisma`. Reuse
cross-feature configuration, middleware, and database helpers.
Compose feature routers in `server/src/routes/` and preserve API
contracts when moving existing endpoints.

------------------------------------------------------------------------

## 5. Installed project-local skills

The project skills are stored in:

``` text
.agents/skills/
```

Read the relevant skill's actual instruction file before applying it. Do
not rely only on the skill name or this summary. Never claim to have
used a skill that was not inspected and followed.

The ten selected skills and their responsibilities are:

  ----------------------------------------------------------------------------------------
  Skill                              Primary responsibility  Use it when
  ---------------------------------- ----------------------- -----------------------------
  `brainstorming`                    Explore a problem,      A feature is new,
                                     clarify requirements,   requirements are unclear,
                                     compare approaches, and trade-offs exist, or the user
                                     align on a design       is still deciding what should
                                     before implementation.  be built.

  `writing-plans`                    Turn an understood      Work is substantial, spans
                                     requirement and agreed  multiple files/layers, has
                                     direction into an       dependencies, or needs staged
                                     actionable              execution.
                                     implementation plan.    

  `frontend-design`                  Design and implement    Creating or materially
                                     coherent, polished      changing screens, layouts,
                                     frontend experiences    component systems, or
                                     and components.         interactions. Always follow
                                                             `design.md`.

  `vercel-react-best-practices`      Apply sound React       Building or changing React
                                     implementation and      components, state, rendering,
                                     performance practices.  data fetching, routing, or
                                                             frontend architecture.

  `backend-architecture`             Shape backend modules,  Creating or changing backend
                                     API boundaries,         modules, endpoint
                                     responsibilities, and   architecture, service
                                     maintainable            boundaries, middleware, or
                                     server-side structure.  cross-module flows.

  `database-design`                  Design relational data  Introducing or materially
                                     models and reason about changing entities,
                                     relationships,          relationships, schema
                                     constraints, indexes,   structure, or data workflows.
                                     and data integrity.     Use MySQL as the selected
                                                             database.

  `prisma-orm-setup`                 Configure and use       Setting up Prisma, changing
                                     Prisma correctly for    Prisma
                                     the repository's        configuration/schema/client
                                     database and installed  usage, or implementing
                                     version.                database access through
                                                             Prisma. Respect Prisma 7.10.1
                                                             and MySQL.

  `systematic-debugging`             Investigate symptoms,   A bug, unexpected behaviour,
                                     isolate root causes,    failing test, runtime error,
                                     and fix the underlying  build failure, or regression
                                     defect rather than      occurs.
                                     guessing.               

  `verification-before-completion`   Verify changes and      **Every task before declaring
                                     substantiate completion it complete**, and whenever
                                     claims with actual      reporting that a test, build,
                                     evidence.               or other check passed.

  `agent-browser`                    Exercise the            Browser-based UI checks,
                                     application through a   end-to-end workflows,
                                     real browser and        navigation, forms, responsive
                                     inspect user-visible    behaviour, or reproducing a
                                     behaviour.              browser-only issue.
  ----------------------------------------------------------------------------------------

If a skill directory or instruction file is missing, report that it is
unavailable. Do not fabricate its instructions or silently replace it
with another skill.

------------------------------------------------------------------------

## 6. Skill orchestration: when and how to combine skills

Choose skills according to the task. The table above is not a
requirement to load all ten skills for every change.

### 6.1 Requirement discovery and design alignment

Use `brainstorming` when the task needs discovery or decisions:

-   The requested outcome is ambiguous.
-   There are multiple viable solution approaches.
-   User workflows, roles, edge cases, or scope need clarification.
-   A feature may affect existing architecture or data.
-   The user is asking what should be built rather than asking for a
    clearly specified implementation.

Do not invoke brainstorming ritualistically for a small, fully specified
change. Ask only the questions needed to resolve consequential
ambiguity.

### 6.2 Planning

Use `writing-plans` after the requirement and intended approach are
sufficiently understood.

A plan is useful when work:

-   Spans multiple files or application layers.
-   Has implementation dependencies or meaningful risks.
-   Requires coordinated schema, API, and UI changes.
-   Is large enough that an ordered sequence reduces mistakes.

Do not create a lengthy plan for a small, local, unambiguous change. Do
not use planning to conceal unresolved requirements; clarify those first
with `brainstorming`.

### 6.3 Backend and database work

Select skills according to the actual change:

-   Backend module, API boundary, middleware, or service design:
    `backend-architecture`.
-   Relational model, relationships, constraints, indexes, or data
    integrity: `database-design`.
-   Prisma setup, schema/client configuration, or Prisma implementation:
    `prisma-orm-setup`.

For a task involving both database design and Prisma implementation, use
`database-design` to reason about the data model and `prisma-orm-setup`
to apply it correctly in the pinned Prisma/MySQL environment. Add
`backend-architecture` when the change also affects module or API
boundaries.

Do not load all backend/database skills for a change that does not touch
their area.

### 6.4 Frontend work

For a screen or meaningful UI change:

1.  Read the relevant parts of `design.md` and inspect existing
    components and tokens.
2.  Use `frontend-design` for the visual structure, interaction design,
    and component implementation.
3.  Use `vercel-react-best-practices` for React correctness, state,
    rendering, and performance.
4.  Use `agent-browser` when the task needs actual browser interaction
    or end-to-end validation.

The two frontend skills have complementary responsibilities. Neither
permits ignoring `design.md`.

### 6.5 Debugging

When something fails or behaves unexpectedly:

1.  Use `systematic-debugging` to reproduce and investigate the issue.
2.  Inspect evidence such as logs, stack traces, network requests, test
    output, and relevant code.
3.  Identify the root cause before editing.
4.  Make the smallest appropriate fix.
5.  Use `verification-before-completion` to verify the fix and check for
    regressions.
6.  Use `agent-browser` as well when the defect is browser-visible or
    depends on a real user workflow.

Do not guess at fixes, make unrelated changes, or repeatedly patch
symptoms without understanding the cause.

### 6.6 Verification is universal

`verification-before-completion` is not reserved for QA-only tasks. It
applies whenever work is about to be declared complete.

Select checks that match the change, for example:

-   Relevant tests.
-   Linting or type/static checks, if configured.
-   Frontend or backend build.
-   Prisma schema/configuration validation where applicable.
-   API request and response checks.
-   Browser interaction checks where applicable.
-   Review of the changed files and affected behaviour.

If a check cannot be run, state that clearly. Distinguish checks that
passed, failed, were not run, or were blocked. Never convert an unrun
check into a success claim.

------------------------------------------------------------------------

## 7. Natural workflow for cross-layer tasks

For work that genuinely spans multiple layers, use this as a
dependency-aware sequence, adapting it to the task:

``` text
Understand the problem and requirements
        ↓
Brainstorm and align on the approach (when needed)
        ↓
Create an implementation plan (when warranted)
        ↓
Define data model and API contracts
        ↓
Implement backend and database changes
        ↓
Implement frontend against the agreed contracts
        ↓
Verify the integrated workflow
```

Relevant skill combinations may be:

-   Discovery/alignment: `brainstorming`
-   Execution planning: `writing-plans`
-   Data model: `database-design` + `prisma-orm-setup`
-   Server structure and endpoints: `backend-architecture`
-   UI: `frontend-design` + `vercel-react-best-practices`
-   Browser workflow: `agent-browser`
-   Defect investigation: `systematic-debugging`
-   Completion evidence: `verification-before-completion`

This is a guide to dependencies, not a mandatory waterfall. Independent
frontend/backend work may proceed in parallel when contracts are clear
and doing so is safe. Do not force parallel work or extra skills when it
adds coordination overhead.

------------------------------------------------------------------------

## 8. Frontend design authority: `design.md`

The root `design.md` is the authoritative frontend design specification.
Read it before creating or materially changing frontend UI.

It defines the visual language and implementation constraints,
including:

-   Light-only Odoo-inspired theme.
-   Odoo purple `#714B67` as primary and teal `#017E84` as secondary,
    used according to the specification.
-   Inter for headings and body; IBM Plex Mono for code, identifiers,
    references, and relevant numeric metadata.
-   Tailwind CSS v4 theme tokens as the source of colours, typography,
    and radii.
-   Component patterns, spacing, tables, forms, status pills, overlays,
    loading/empty/error states, and interaction details.
-   Motion and reduced-motion requirements.
-   Accessibility and responsive behaviour.
-   India-first content conventions.
-   Prohibited generic AI-builder patterns, fabricated proof, copied
    Odoo branding/assets, and unapproved visual treatments.

Important implementation rules:

-   Do not invent new colours, fonts, radii, shadows, or component
    styles.
-   Do not hardcode colour hex values in components; use the defined
    tokens, subject to the chart-stroke exception in `design.md`.
-   Follow the specified Iconify/Lucide-style stroke icon approach.
-   Do not copy Odoo's logo, screenshots, statistics, customer quotes,
    or imply Odoo endorsement.
-   Do not use retired dark-theme, saffron/orange, or rose-theme values.
-   Do not fabricate customer logos, metrics, testimonials,
    certifications, or compliance claims.
-   Reuse the closest specified component pattern when something is not
    defined, and report the gap rather than inventing a new design
    system.
-   Preserve semantic HTML, keyboard support, visible focus, accessible
    labels, and reduced-motion behaviour.

### Open items in the design specification

`design.md` identifies some items as pending confirmation, including the
proposed dashboard shell, mobile layouts, and real landing-page proof
assets. Do not silently treat proposed or pending items as confirmed
requirements. Ask the user or team when a pending decision materially
affects implementation.

The design file governs frontend appearance and interaction. It does not
define backend business rules or database architecture.

------------------------------------------------------------------------

## 9. API, authentication, and security conventions

When the relevant feature requires them:

-   Keep request validation at the API boundary using Zod.
-   Separate authentication (who the user is) from authorization (what
    the user can do).
-   Apply RBAC based on actual roles and permissions required by the
    product.
-   Use short-lived access tokens and longer-lived refresh tokens
    according to the established authentication design.
-   Keep secrets and credentials in environment variables; never commit
    them.
-   Configure CORS, Helmet, cookie handling, and rate limits
    deliberately.
-   Use consistent response and error structures across endpoints.
-   Do not add security mechanisms mechanically without understanding
    the threat or endpoint.

Do not invent roles, permissions, OAuth providers, or authentication
flows that the problem statement does not require. Confirm consequential
security decisions with the user.

------------------------------------------------------------------------

## 10. Environment, dependencies, and repository hygiene

-   Keep project configuration and dependencies local to this
    repository.
-   Do not install packages globally unless the user explicitly requests
    it.
-   Keep `.env` and other secret-bearing files out of version control.
-   Maintain an accurate `.env.example` containing variable names and
    safe placeholders, not real credentials.
-   Avoid committing generated build output, local caches, logs, or
    dependency directories.
-   Preserve the project-local `.agents/skills/` directory and relevant
    skill installation manifest/lockfile so teammates can use the same
    skills after cloning.
-   Do not add Docker, Docker Compose, Redis, cache infrastructure, or
    PostgreSQL.
-   Update the README when setup commands, required environment
    variables, or developer workflows materially change.

------------------------------------------------------------------------

## 11. Browser and user-workflow validation

Use `agent-browser` when the task requires validation through the
running application in a browser.

Examples:

-   Complete a user workflow from navigation through submission.
-   Check route transitions and protected-route behaviour.
-   Exercise forms, validation messages, tables, filters, pagination,
    and overlays.
-   Inspect responsive layouts at relevant viewport sizes.
-   Reproduce a user-visible issue.

Do not use browser automation as a substitute for unit, integration,
API, or database checks. Choose the validation method that provides
evidence for the behaviour being changed.

------------------------------------------------------------------------

## 12. Definition of completion

Before reporting a task as complete:

1.  Review the actual changes against the user's request.
2.  Confirm that no unrelated files or behaviour were changed.
3.  Run the relevant verification steps.
4.  Inspect failures and resolve them when within scope.
5.  Confirm that frontend, backend, API, and database contracts remain
    consistent where affected.
6.  Report exactly what was changed and what was verified.
7.  Clearly disclose anything not tested, blocked, or left unresolved.

Do not claim that a feature works merely because its code was written.
Do not claim a build, test, browser workflow, or database check passed
unless it was actually executed successfully.

------------------------------------------------------------------------

## 13. Final operating rule

Use the installed skills as specialized guidance selected for the task
at hand. Use this file to preserve project decisions and coordinate the
work. Use `design.md` to preserve the frontend design.

Do not force every skill, every architectural layer, or every
verification tool into every task. Choose the smallest sound workflow
that meets the requirement, respects the repository, and can be
verified.
