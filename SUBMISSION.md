# Submission

## Links

- **GitHub repository:** Not yet pushed to a remote repository (local `main` branch contains incremental milestone commits; no GitHub remote/credentials were configured in this workspace).
- **Live application:** Not deployed externally (running and verified locally on `http://localhost:5173` + `http://localhost:5000` + PostgreSQL 17; deployment configs for Vercel, Render, and Supabase are included).

## Notes for the Reviewer

- Local development requires zero external PostgreSQL installation: run `npm run db:local` inside `backend/` to start an isolated PostgreSQL 17 instance via `embedded-postgres`, then apply migrations (`npm run db:migrate`) and seed data (`npm run db:seed`).
- Automated integration tests (`cd backend && npm test`) run against a separate `task_tracker_test` database on the same PostgreSQL server so seeded demo data is preserved.
- Browser DevTools automation could not attach because Chrome remote debugging (`DevToolsActivePort`) was not active locally; therefore, verification rests on all 16 automated backend Supertest integration tests, `vite build`, and live HTTP checks through the Vite `/api` proxy.

## Demo credentials

| Role | Email | Password |
|------|-------|----------|
| Manager (Krishna Chauhan) | `manager@taskflow.dev` | `Manager123!` |
| Member (Mayank Singh) | `mayank@taskflow.dev` | `Member123!` |

*(Additional seeded members with password `Member123!`: `dev@taskflow.dev` (Dev Tomar), `sahil@taskflow.dev` (Sahil Singh), `sunny@taskflow.dev` (Sunny Chaudhary), `rohan@taskflow.dev` (Rohan Verma), `ananya@taskflow.dev` (Ananya Sharma).)*

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | React 18, Vite, Tailwind CSS v4, React Router, Axios, Recharts, Lucide React | Fast SPA tooling, responsive SaaS UI, clean client routing, and interactive SVG charts |
| Backend | Node.js, Express.js, Zod, JWT (`jsonwebtoken`), `bcrypt`, Helmet, CORS | Explicit middleware pipeline for RBAC, transactional business rules, and centralized error handling |
| Database | PostgreSQL 17 + Prisma ORM (`embedded-postgres` locally) | Enforces relational foreign keys, composite unique constraints, `CHECK` constraints, and atomic transactions |
| Hosting | Configured for Vercel (frontend), Render (backend), Supabase (PostgreSQL) | Free-tier friendly split matching clean frontend/backend/database separation |

## Goal checklist

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | JWT + bcrypt auth; `MANAGER` vs `MEMBER` enforced in middleware & project queries; verified by tests. |
| 2 | Projects | Done | Create, edit, soft archive/restore, owner & members; archived hidden by default; verified by tests. |
| 3 | Tasks inside projects | Done | Full CRUD, priority, due date, same-project dependencies with cycle detection; verified by tests. |
| 4 | Task lifecycle with rules | Done | Strict `BACKLOG → IN_PROGRESS → IN_REVIEW → DONE`, `BLOCKED` saves/restores `previousStatus`, `DONE → IN_REVIEW` reopen, blocker completion check; verified by tests. |
| 5 | Assignment | Done | M:N `TaskAssignee`, project-member-only enforcement, auto-unassign + history on project member removal, `My Tasks` view; verified by tests. |
| 6 | Finding things | Done | Server-side search (`title`/`description`), filters, logical priority/dueDate/updatedAt sorting, pagination with totals; verified by tests. |
| 7 | Acting on many tasks at once | Done | Bulk status/assignee/dueDate with per-task success/error report + CSV export matching active filters; verified by tests. |
| 8 | Dashboard | Done | DB-driven KPIs, status chart, assignee workload stacked bar chart, 8-week completion trend, role-scoped views; verified by tests. |
| 9 | History you cannot rewrite | Done | Append-only `TaskHistory` + `Comment` generated inside transactions; `PUT/PATCH/DELETE` blocked with `403`; verified by tests. |
| 10 | Overdue alerts | Done | Alerts page + nav count badge; assignee-only dismissal; automatic reappearance via `dueDateVersion` increment on due-date change; verified by tests. |

## How much time did you actually spend?

Built end-to-end across a single focused multi-phase engineering session (~6–7 hours equivalent of architecture, schema/migrations, backend services, integration tests, 14-page React frontend, and documentation).

## What would you do next, with another 12 hours?

1. Deploy live to Supabase, Render, and Vercel and run Playwright/Chrome end-to-end UI tests against the deployed URLs.
2. Code-split Recharts and heavy route bundles with `React.lazy` to reduce the initial JS bundle below Vite's 500 kB chunk warning.
3. Add a drag-and-drop Kanban board view (calling the same `PATCH /api/tasks/:id/status` lifecycle endpoint) and move dashboard assignee aggregations to native PostgreSQL `GROUP BY` queries for 100x scale.

## What are you least happy with in this codebase, and why?

1. **Bundle size:** `vite build` currently emits a 788.68 kB main JS chunk (222.16 kB gzipped) because Recharts is bundled eagerly instead of lazily loaded on `/dashboard`.
2. **Dashboard aggregation in JS:** `backend/src/routes/dashboard.js` summarizes per-project and per-assignee counts in JavaScript from selected task fields rather than pure SQL `FILTER` aggregations, which is fine at ~30–1,000 tasks but would be a bottleneck at 100x scale.
3. **Browser UI verification:** Live HTTP API checks and `vite build` succeeded, but automated headless/DevTools Chrome walkthroughs could not connect locally without an active Chrome remote debugging session.
