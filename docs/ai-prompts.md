# AI Prompts & Corrections Log

This project was developed with AI assistance inside Antigravity. Below is the chronological record of the major prompts, generated outputs, and manual/diagnostic corrections applied during development.

## 1. Environment Discovery & Local PostgreSQL Bootstrapping

### Prompt
Inspect the existing workspace (`README.md`, `SUBMISSION.md`, `docs/`) and check local tooling (`node`, `npm`, `git`, `psql`, `docker`) before scaffolding the backend and frontend.

### What I Got
Found `README.md`, `SUBMISSION.md`, `.gitignore`, and the five `docs/` stubs, plus Node `v26.3.0` and npm `11.16.0`. However, neither `psql` nor `docker` was installed locally, and running `git status` walked up to the Windows user home directory (`../../`) because no `.git` repository existed inside the project folder yet.

### What I Corrected
- Initialized an isolated repository directly inside the workspace with `git init -b main` so commits stayed scoped to `takehome-01-project-task-tracker`.
- Added `embedded-postgres` as a backend devDependency and wrote `backend/scripts/start-local-db.js` to bootstrap a genuine PostgreSQL 17.12 instance in `backend/.pgdata/` (gitignored) instead of falling back to SQLite or mocked storage.

## 2. Database Schema, Constraints & Seed Data

### Prompt
Generate the Prisma schema for all 9 entities (`User`, `Project`, `ProjectMember`, `Task`, `TaskAssignee`, `TaskDependency`, `TaskHistory`, `Comment`, `AlertDismissal`) with proper foreign keys, indexes, and unique constraints, plus a realistic seed script with 30 tasks and 8 weeks of completion history.

### What I Got
Generated `backend/prisma/schema.prisma`, initial migration `20261207174904_init`, and `backend/prisma/seed.js`.

### What I Corrected
- Prisma schema syntax does not natively express `CHECK ("taskId" <> "blockingTaskId")`, so I created a second custom SQL migration (`20261207174925_add_dependency_self_check`) to enforce no self-dependencies at the PostgreSQL constraint level in addition to service validation.
- Updated `backend/package.json` to ensure `embedded-postgres` targeted the stable `^17.12.0-beta.19` release after checking the npm registry.

## 3. Backend Services, Lifecycle Rules & Vitest Integration Suite

### Prompt
Implement the Express REST API covering JWT auth, RBAC, task lifecycle transitions, BFS cycle detection, project member removal auto-unassignment, server-side search/filter/sort/pagination, bulk partial-success operations, CSV export, dashboard analytics, immutable history/comments, and `dueDateVersion`-based overdue alerts, along with Vitest + Supertest integration tests.

### What I Got
Generated the modular Express routes/services (`auth.js`, `users.js`, `projects.js`, `tasks.js`, `dashboard.js`, `alerts.js`, `lifecycleService.js`, `taskService.js`, `historyService.js`) and 5 Vitest test files.

### What I Corrected
- **Vitest worker environment isolation bug (caught during test design):** Setting `process.env.DATABASE_URL` inside `tests/globalSetup.js` only modifies the coordinator process, which meant Vitest test worker threads would still read `backend/.env` and accidentally wipe the seeded `task_tracker` dev database instead of `task_tracker_test`. I added `tests/envSetup.js` via `setupFiles` in `vitest.config.js` so every worker sets `DATABASE_URL` to `task_tracker_test` before importing Prisma.
- Added explicit `router.all` `403` guards on `PUT/PATCH/DELETE` for `/:id/history*` and `/:id/comments*` so attempts to tamper with immutable timeline entries return a clear `403` rather than a generic `404`.

## 4. React + Vite + Tailwind Frontend & Live Verification

### Prompt
Build all 14 required React pages (`Login`, `Register`, `ManagerDashboard`, `MemberDashboard`, `ProjectsList`, `ProjectDetails`, `ProjectForm`, `AllTasks`, `MyTasks`, `TaskDetails`, `TaskForm`, `Alerts`, `TeamManagement`, `Settings`) wired to the REST API with Tailwind CSS v4 and Recharts.

### What I Got
Generated the full React SPA, `vercel.json` SPA rewrite config, and verified production bundling via `vite build` (0 errors, 2097 modules transformed).

### What I Corrected
- **Browser verification fallback:** Attempted to connect the Chrome DevTools browser verification agent to `http://localhost:5173`, which failed because Chrome remote debugging (`DevToolsActivePort`) was not enabled in the local environment. Rather than assuming UI API integration worked, I verified the live Vite dev proxy (`http://localhost:5173/api/*`) talking to the running Express server and seeded PostgreSQL 17 database via direct HTTP requests across Manager and Member flows.
