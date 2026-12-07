# Technical Decisions

## Decision 1 — PostgreSQL + Prisma ORM with `embedded-postgres` for Local Dev

- **Chose:** PostgreSQL 17 with Prisma ORM (`prisma/schema.prisma`), using `embedded-postgres` for zero-install local database execution and standard `DATABASE_URL` for Supabase PostgreSQL in production.
- **Rejected:** SQLite locally (risks dialect divergence on enums, `ILIKE` case-insensitive filtering, and `CHECK` constraints) or Firebase/Firestore (poor fit for multi-table joins, transactions, and referential integrity).
- **Why:** The domain relies heavily on relational constraints—composite uniques on `ProjectMember` and `TaskAssignee`, cascade/restrict delete rules, transactional audit writes, and database-level `CHECK` constraints. Running real PostgreSQL 17 locally via `embedded-postgres` ensured our Vitest suite exercised the exact same SQL engine planned for Supabase.

## Decision 2 — `dueDateVersion` Integer Counter for Overdue Alert Reappearance

- **Chose:** Added an integer `dueDateVersion` column on `Task` (starting at `1`, incremented whenever `dueDate` changes) and stored `dueDateVersion` on `AlertDismissal`.
- **Rejected:** Comparing `AlertDismissal.dismissedDueDate === Task.dueDate` directly by timestamp.
- **Why:** Timestamp equality across JS `Date`, ISO strings, timezone offsets, and PostgreSQL `TIMESTAMP(3)` serialization is brittle (a normalized midnight vs `23:59:59Z` formatting tweak could falsely match or mismatch). Checking `dismissal.dueDateVersion === task.dueDateVersion` is an exact integer comparison, and also lets the API report `wasPreviouslyDismissedForOldDate` accurately in the UI.

## Decision 3 — Sequential Per-Task Validation in Bulk Operations

- **Chose:** Iterating through `taskIds` sequentially inside `POST /api/tasks/bulk`, running each task's update inside its own `prisma.$transaction` and collecting `{ taskId, code, title, success, error }` results.
- **Rejected:** Wrapping the entire bulk request in one transaction (all-or-nothing) or running all updates concurrently with `Promise.all`.
- **Why:** A single transaction violates the requirement that one illegal task transition must not cancel valid updates in the batch. Running sequentially avoids potential row-lock contention/deadlocks when multiple tasks in the same batch share dependencies or history writes, and returns deterministic per-task feedback.

## Decision 4 — Self-Registration Locked to `MEMBER` Role

- **Chose:** `POST /api/auth/register` ignores any client-supplied `role` field and always creates `role: 'MEMBER'`. Managers are provisioned via seed data or by an existing Manager on the Team Management page (`POST /api/users` / `PATCH /api/users/:id`).
- **Rejected:** Allowing users to pick `MANAGER` vs `MEMBER` on the public registration form.
- **Why:** Allowing self-selection of `MANAGER` on an open registration endpoint would let any user bypass RBAC simply by registering a second account. Keeping registration locked to `MEMBER` upholds server-enforced authorization while still allowing evaluators to test registration cleanly.

## Decision 5 — Sorting Tasks by Priority Without Redundant Rank Columns

- **Chose:** Relying on Prisma's typed `orderBy: { priority: direction }` directly over the PostgreSQL `TaskPriority` enum.
- **Rejected (initially):** Adding a denormalized `priorityRank` integer column (`1/2/3`) on `Task` or dropping down to raw SQL `CASE WHEN priority = 'HIGH' ...` queries.
- **Later reversed:** While designing the `GET /api/tasks` sorter, I initially planned to add a `priorityRank` integer column (or write a `$queryRaw` query) because alphabetical string sorting puts `HIGH` < `LOW` < `MEDIUM`. I reversed that plan after verifying how PostgreSQL implements native `CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH')`: PostgreSQL compares enum values by their declaration order (`LOW < MEDIUM < HIGH`), not alphabetically. Declaring the enum in `LOW, MEDIUM, HIGH` order in `schema.prisma` gave us exact logical severity sorting via standard Prisma `orderBy` with zero extra columns or raw SQL, and we verified this behavior in `tests/search-bulk-history-alerts.test.js`.

## Decision 6 — Storing `previousStatus` on `Task` for `BLOCKED` Transitions

- **Chose:** Adding a nullable `previousStatus` column on `Task` populated when entering `BLOCKED` and cleared upon unblocking.
- **Rejected:** Querying the most recent `STATUS_CHANGED` row from `TaskHistory` whenever a task is unblocked.
- **Why:** Storing `previousStatus` directly on `Task` keeps `getAllowedTransitions(task)` synchronous and `O(1)` for every task returned in list endpoints (`All Tasks`, `My Tasks`, `Project Details`), without extra subqueries against `TaskHistory`.
