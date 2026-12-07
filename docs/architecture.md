# Architecture

## Moving Pieces & Communication

TaskFlow is organized as a three-tier web application with strict separation between the browser client, the REST API server, and the relational database:

1. **Frontend SPA (`frontend/`)**
   - Built with **React 18**, **Vite**, **Tailwind CSS v4**, **React Router v7**, **Axios**, **Recharts**, and **Lucide React**.
   - Communicates exclusively with the backend over HTTPS/HTTP REST JSON endpoints (`/api/*`) using an Axios client (`src/api/client.js`) that attaches a `Bearer <JWT>` header from `localStorage` and handles `401` session expiration.
   - In local development, Vite proxies `/api/*` requests to `http://localhost:5000`. In production, `VITE_API_URL` points directly to the hosted Express API URL, and `frontend/vercel.json` rewrites SPA routes to `/index.html`.

2. **Backend REST API (`backend/`)**
   - Built with **Node.js**, **Express.js**, **Prisma Client**, **Zod**, **bcrypt**, and **jsonwebtoken**.
   - Enforces all security, role-based access control (`MANAGER` vs `MEMBER`), project membership checks, task lifecycle state machine rules, dependency cycle detection, bulk partial-success execution, immutable audit logging, and overdue alert dismissal versioning on the server.
   - Organized into:
     - `src/middleware/` (`auth.js`, `validate.js`, `errorHandler.js`)
     - `src/routes/` (`auth.js`, `users.js`, `projects.js`, `tasks.js`, `dashboard.js`, `alerts.js`)
     - `src/services/` (`lifecycleService.js`, `taskService.js`, `historyService.js`)

3. **Database Layer (`backend/prisma/`)**
   - **PostgreSQL 17** managed via **Prisma ORM** (`prisma/schema.prisma` + SQL migrations in `prisma/migrations/`).
   - Locally, `backend/scripts/start-local-db.js` runs an isolated PostgreSQL 17 instance via `embedded-postgres` on port `5432` (so no global system service is required). In production, `DATABASE_URL` points to managed **Supabase PostgreSQL**.

## Deployment Topology

| Layer | Local Development | Production Target |
|---|---|---|
| Browser Client | Vite dev server (`http://localhost:5173`) | **Vercel** (static SPA + rewrite rules) |
| API Server | Express.js (`http://localhost:5000`) | **Render** Web Service (`npm start`) |
| Relational Database | Local PostgreSQL 17 (`embedded-postgres`, port `5432`) | **Supabase** Managed PostgreSQL |

## Representative Request Path End-to-End

**Action:** A Member moves a task from `IN_REVIEW` to `DONE` (`PATCH /api/tasks/:id/status` with `{ "status": "DONE" }`).

1. **Client (`TaskDetailsPage.jsx`)**: The UI displays only legal transitions from `task.allowedTransitions`. When the user clicks **Move to Done**, Axios sends `PATCH /api/tasks/<id>/status` with `Authorization: Bearer <token>`.
2. **Authentication (`middleware/auth.js`)**: `authenticate` verifies the JWT signature using `JWT_SECRET`, queries the `User` table by `sub`, confirms `isActive === true`, and attaches `req.user` (with authoritative DB `role`).
3. **Body Validation (`middleware/validate.js`)**: `validateBody` parses `{ status }` against the Zod `transitionStatusSchema` (`BACKLOG | IN_PROGRESS | IN_REVIEW | BLOCKED | DONE`).
4. **Transactional Business Logic (`services/taskService.js` & `lifecycleService.js`)**:
   - Opens a `prisma.$transaction`.
   - Loads the `Task`, its `Project.key`, and all `blockedBy` dependencies (`TaskDependency` joined with `blockingTask`).
   - If `req.user.role === 'MEMBER'`, verifies a `ProjectMember` row exists for `(task.projectId, req.user.id)` (returns `403` if not).
   - Calls `validateStatusTransition(task, 'DONE', blockingTasks, task.project.key)`:
     - Verifies `'DONE'` is in `getAllowedTransitions(task)`.
     - Checks whether any blocking task has `status !== 'DONE'`. If incomplete blockers exist, throws `AppError(400, ...)` listing the blocking task codes and titles; the transaction aborts and the database remains untouched.
   - Updates `Task.status = 'DONE'`, `previousStatus = null`, and `completedAt = new Date()`.
   - Inserts an append-only `TaskHistory` row (`action: 'STATUS_CHANGED'`, `field: 'status'`, `oldValue: 'IN_REVIEW'`, `newValue: 'DONE'`, `actorId: req.user.id`).
5. **Response & UI Update**: The server returns `200 OK` with the formatted task (including recomputed `allowedTransitions: ['IN_REVIEW']` and `isOverdue: false`). The frontend updates task state, refreshes the timeline, refreshes the navigation overdue-alert badge via `GET /api/alerts/count`, and displays a success toast.

## What Was Deliberately Not Built (and Why)

- **Drag-and-drop Kanban board**: Listed as an optional stretch idea. Prioritized strict server-side workflow validation, bulk partial-success handling, and server-side paginated search tables over drag-and-drop UI complexity.
- **Email digest notifications & @-mentions**: Out of scope for the 10 core goals; in-app overdue alerts with persistent `dueDateVersion` reappearance satisfy overdue visibility without external SMTP/email provider dependencies.
- **Real-time WebSockets**: Task updates, comments, and alert counts refresh cleanly after mutations; adding a WebSocket/SSE pub-sub layer adds operational complexity on free-tier sleeping hosts without solving a core requirement.
- **Per-project custom fields & time tracking**: Optional stretch items intentionally excluded to keep the relational schema normalized, focused, and easy to reason about.
