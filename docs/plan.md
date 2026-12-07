# Development Plan

## Session / Phase Breakdown

Because this project was built end-to-end in a structured engineering sequence, work was split into six focused phases matching our Git commit milestones:

1. **Phase 1 — Workspace Inspection & Scaffolding**
   - Inspected `README.md`, `SUBMISSION.md`, and `docs/` stubs.
   - Initialized an isolated Git repository (`main`) and separated `backend/` and `frontend/` packages with `.env.example` templates and `.gitignore`.
2. **Phase 2 — Database & Schema Engineering**
   - Designed the normalized 9-table PostgreSQL schema in `backend/prisma/schema.prisma`.
   - Configured local PostgreSQL 17 (`embedded-postgres` in `scripts/start-local-db.js`) and generated two Prisma migrations (core schema + SQL `CHECK` constraint for self-dependencies).
   - Built an idempotent seed script (`prisma/seed.js`) with 1 manager, 6 members, 5 projects (4 active, 1 archived), 30 tasks, dependencies, comments, immutable history, and overdue alerts.
3. **Phase 3 — Backend Business Logic & REST APIs**
   - Implemented JWT + `bcrypt` authentication and `MANAGER` / `MEMBER` RBAC middleware.
   - Built `lifecycleService.js` (state machine + BFS cycle detection), `historyService.js`, and `taskService.js` (shared between single-task endpoints and bulk partial-success execution).
   - Built Express routes for auth, team management, projects (soft archive/restore, member removal auto-unassignment), tasks (server-side search/filter/sort/pagination, CSV export, dependencies, immutable timeline/comments), dashboard analytics, and versioned overdue alerts.
4. **Phase 4 — Automated Backend Testing**
   - Wrote 16 integration tests across 5 Vitest + Supertest suites running against a real PostgreSQL test database (`task_tracker_test`).
5. **Phase 5 — Frontend Application**
   - Built the React + Vite + Tailwind CSS v4 SPA with all 14 required pages, role-aware navigation, live overdue alert count badge, Recharts analytics, bulk action result modal, and confirmation dialogs.
   - Verified production bundling via `npm run build` and live HTTP smoke checks against the Vite proxy + Express + PostgreSQL stack.
6. **Phase 6 — Documentation & Submission**
   - Documented actual architecture, schema, technical decisions (including reversed decision), AI prompts, and honest submission status.

## Build Order & Rationale

We built **database → backend business logic → automated backend tests → frontend UI** because the assignment explicitly weights server-side correctness (RBAC, lifecycle transitions, dependency cycles, bulk partial success, immutable history, and alert reappearance) above visual polish. Locking down the relational schema and verifying all 16 backend invariants with Supertest before writing React components prevented UI assumptions from dictating flawed backend contracts.

## Estimated vs. Actual Effort

| Area | Estimated | Actual Notes |
|---|---|---|
| Environment & PostgreSQL setup | ~30 min | ~45 min (required setting up `embedded-postgres` since `psql`/Docker were absent locally) |
| Schema, migrations & seed | ~1 hr | ~45 min |
| Backend services, routes & tests | ~4 hrs | ~3.5 hrs (all 16 tests passed cleanly once test-worker env setup was fixed) |
| React UI (14 pages + Recharts) | ~4.5 hrs | ~4 hrs |
| Verification & Documentation | ~2 hrs | ~1.5 hrs |

## Scope Cuts & Deferrals

- **Optional stretch features** (drag-and-drop Kanban board, saved filter views, email digests, @-mentions) were intentionally deferred to ensure all 10 mandatory goals were completely built and tested.
- **Cloud deployment (Supabase + Render + Vercel)** was prepared in configuration (`backend/.env.example`, `frontend/.env.example`, `frontend/vercel.json`) rather than pushed live because external cloud/GitHub credentials were not configured in this local workspace.
