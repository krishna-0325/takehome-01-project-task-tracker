# Database Schema

The database uses **PostgreSQL** with **Prisma ORM** (`backend/prisma/schema.prisma`) and two versioned migrations in `backend/prisma/migrations/`.

## Tables, Columns, and Types

### `User`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `TEXT` (UUID) | Primary Key |
| `name` | `TEXT` | Not null |
| `email` | `TEXT` | Unique, Not null |
| `passwordHash` | `TEXT` | Not null (bcrypt hash) |
| `role` | `Role` enum (`MANAGER`, `MEMBER`) | Default `MEMBER`, Indexed |
| `jobTitle` | `TEXT` | Nullable |
| `isActive` | `BOOLEAN` | Default `true` |
| `createdAt` | `TIMESTAMP(3)` | Default `now()` |
| `updatedAt` | `TIMESTAMP(3)` | Auto-updated |

### `Project`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `TEXT` (UUID) | Primary Key |
| `key` | `TEXT` | Unique (2–10 uppercase alphanumeric chars) |
| `name` | `TEXT` | Not null |
| `description` | `TEXT` | Default `""` |
| `ownerId` | `TEXT` (UUID) | FK → `User.id` (`ON DELETE RESTRICT`), Indexed |
| `isArchived` | `BOOLEAN` | Default `false`, Indexed |
| `archivedAt` | `TIMESTAMP(3)` | Nullable |
| `createdAt` | `TIMESTAMP(3)` | Default `now()` |
| `updatedAt` | `TIMESTAMP(3)` | Auto-updated |

### `ProjectMember`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `TEXT` (UUID) | Primary Key |
| `projectId` | `TEXT` (UUID) | FK → `Project.id` (`ON DELETE CASCADE`) |
| `userId` | `TEXT` (UUID) | FK → `User.id` (`ON DELETE CASCADE`), Indexed |
| `joinedAt` | `TIMESTAMP(3)` | Default `now()` |
| *Unique* | `(projectId, userId)` | Prevents duplicate membership |

### `Task`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `TEXT` (UUID) | Primary Key |
| `projectId` | `TEXT` (UUID) | FK → `Project.id` (`ON DELETE CASCADE`) |
| `taskNumber` | `INTEGER` | Sequential per project (`ACME-1`, `ACME-2`); `UNIQUE(projectId, taskNumber)` |
| `title` | `TEXT` | Not null |
| `description` | `TEXT` | Default `""` |
| `priority` | `TaskPriority` enum (`LOW`, `MEDIUM`, `HIGH`) | Default `MEDIUM`, Indexed |
| `status` | `TaskStatus` enum (`BACKLOG`, `IN_PROGRESS`, `IN_REVIEW`, `BLOCKED`, `DONE`) | Default `BACKLOG` |
| `previousStatus` | `TaskStatus` enum | Nullable; captures prior status when moved to `BLOCKED` |
| `dueDate` | `TIMESTAMP(3)` | Nullable; indexed with `status` |
| `dueDateVersion` | `INTEGER` | Default `1`; incremented whenever `dueDate` changes |
| `completedAt` | `TIMESTAMP(3)` | Nullable; set on `DONE`, cleared on reopen, Indexed |
| `createdById` | `TEXT` (UUID) | FK → `User.id` (`ON DELETE RESTRICT`) |
| `createdAt` | `TIMESTAMP(3)` | Default `now()` |
| `updatedAt` | `TIMESTAMP(3)` | Auto-updated, Indexed |

### `TaskAssignee`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `TEXT` (UUID) | Primary Key |
| `taskId` | `TEXT` (UUID) | FK → `Task.id` (`ON DELETE CASCADE`) |
| `userId` | `TEXT` (UUID) | FK → `User.id` (`ON DELETE CASCADE`), Indexed |
| `assignedAt` | `TIMESTAMP(3)` | Default `now()` |
| *Unique* | `(taskId, userId)` | Prevents duplicate assignments |

### `TaskDependency`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `TEXT` (UUID) | Primary Key |
| `taskId` | `TEXT` (UUID) | FK → `Task.id` (`ON DELETE CASCADE`) — dependent task |
| `blockingTaskId` | `TEXT` (UUID) | FK → `Task.id` (`ON DELETE CASCADE`), Indexed — blocking task |
| `createdAt` | `TIMESTAMP(3)` | Default `now()` |
| *Unique* | `(taskId, blockingTaskId)` | Prevents duplicate dependency edges |
| *Check* | `task_dependency_no_self_check` | `CHECK ("taskId" <> "blockingTaskId")` prevents self-dependency at DB level |

### `TaskHistory`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `TEXT` (UUID) | Primary Key |
| `taskId` | `TEXT` (UUID) | FK → `Task.id` (`ON DELETE CASCADE`) |
| `actorId` | `TEXT` (UUID) | FK → `User.id` (`ON DELETE RESTRICT`) |
| `action` | `HistoryAction` enum | `CREATED`, `FIELD_UPDATED`, `STATUS_CHANGED`, `ASSIGNED`, `UNASSIGNED`, `DEPENDENCY_ADDED`, `DEPENDENCY_REMOVED`, `COMMENTED` |
| `field` | `TEXT` | Nullable |
| `oldValue` | `TEXT` | Nullable |
| `newValue` | `TEXT` | Nullable |
| `createdAt` | `TIMESTAMP(3)` | Default `now()`, Indexed (`(taskId, createdAt)` and `(createdAt)`) |

### `Comment`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `TEXT` (UUID) | Primary Key |
| `taskId` | `TEXT` (UUID) | FK → `Task.id` (`ON DELETE CASCADE`) |
| `authorId` | `TEXT` (UUID) | FK → `User.id` (`ON DELETE RESTRICT`) |
| `body` | `TEXT` | Not null |
| `createdAt` | `TIMESTAMP(3)` | Default `now()`, Indexed `(taskId, createdAt)` |

### `AlertDismissal`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `TEXT` (UUID) | Primary Key |
| `taskId` | `TEXT` (UUID) | FK → `Task.id` (`ON DELETE CASCADE`) |
| `userId` | `TEXT` (UUID) | FK → `User.id` (`ON DELETE CASCADE`), Indexed |
| `dueDateVersion` | `INTEGER` | Matches `Task.dueDateVersion` at time of dismissal |
| `dismissedDueDate` | `TIMESTAMP(3)` | Snapshot of the due date dismissed |
| `dismissedAt` | `TIMESTAMP(3)` | Default `now()` |
| *Unique* | `(taskId, userId)` | One latest dismissal state per user per task |

## Relationships

- **One-to-Many (1:N)**:
  - `User` → `Project` (`ownerId`, owned projects)
  - `User` → `Task` (`createdById`, created tasks)
  - `Project` → `Task` (`projectId`)
  - `Task` → `TaskHistory` (`taskId`)
  - `User` → `TaskHistory` (`actorId`)
  - `Task` → `Comment` (`taskId`)
  - `User` → `Comment` (`authorId`)
  - `Task` → `AlertDismissal` (`taskId`) and `User` → `AlertDismissal` (`userId`)
- **Many-to-Many (M:N)** via explicit join tables:
  - `Project` ↔ `User` via `ProjectMember`
  - `Task` ↔ `User` via `TaskAssignee`
  - `Task` ↔ `Task` (self-referencing DAG) via `TaskDependency`

## Database vs. Application Constraints

- **Enforced by PostgreSQL**:
  - Primary keys, foreign-key referential integrity (`CASCADE` on join/child records, `RESTRICT` on `ownerId`/`actorId`/`authorId`/`createdById` to preserve audit attribution), `NOT NULL`, enum value validation (`Role`, `TaskPriority`, `TaskStatus`, `HistoryAction`), unique constraints (`User.email`, `Project.key`, `(projectId, taskNumber)`, `(projectId, userId)`, `(taskId, userId)`, `(taskId, blockingTaskId)`), and the SQL `CHECK ("taskId" <> "blockingTaskId")` constraint on `TaskDependency`.
- **Enforced by Application Code (`src/services/`)**:
  - **Lifecycle transitions & blocker completion checks**: State-machine rules depend on multi-row state (`TaskDependency` + `blockingTask.status`) and return domain-specific HTTP `400` explanations.
  - **Project-member-only assignment**: Validating that every `TaskAssignee.userId` belongs to the same `projectId` in `ProjectMember` (and atomically unassigning + writing `TaskHistory` when a member leaves a project) spans multiple tables inside a Prisma transaction.
  - **Cross-project dependency guard & cycle detection**: Requires traversing the project's dependency graph via BFS (`validateDependencyAddition`).
  - **History & comment immutability**: No update/delete API endpoints exist; explicit `403` guard rejects `PUT`/`PATCH`/`DELETE` requests.

## Deliberate Denormalisation

1. **`Task.previousStatus` and `Task.completedAt`**: Technically derivable from `TaskHistory`, but storing them directly on `Task` keeps status-unblock validation (`O(1)` read) and 8-week completion trend SQL queries simple and fast without scanning `TaskHistory`.
2. **`Task.dueDateVersion` & `AlertDismissal.dismissedDueDate`**: `dueDateVersion` is a monotonic counter incremented on `dueDate` edits, making dismissal reappearance an exact integer equality check (`dismissal.dueDateVersion === task.dueDateVersion`).
3. **`Task.taskNumber`**: Denormalized per-project sequence (`max(taskNumber) + 1` inside a transaction) to provide human-friendly issue keys (`ACME-4`) instead of raw UUIDs.

## What Would Break First at 100x Data

At 100x scale (~3,000+ active tasks per project, tens of thousands of tasks overall):
1. **Unbounded `GET /api/dashboard` aggregations**: Currently `dashboard.js` loads all projects' task `{ status, dueDate }` rows and all `User.taskAssignments` into Node memory to compute assignee breakdown and project progress. At 100x scale, those should move into SQL `GROUP BY` / `FILTER (WHERE ...)` aggregate queries or materialized summary views.
2. **Search `ILIKE '%term%'`**: `contains` with `mode: 'insensitive'` performs sequential/trigram scans on `title` and `description`. Adding PostgreSQL `pg_trgm` GIN indexes (or a `tsvector` full-text search index) would keep search sub-10ms.
3. **CSV Export (`GET /api/tasks/export`)**: Loads all matching tasks into memory before building the CSV string; at 100x rows, streaming results in chunks via a database cursor would prevent memory spikes.
4. **Per-project `taskNumber` generation**: Using `MAX(taskNumber) + 1` inside concurrent transactions could hit `UNIQUE(projectId, taskNumber)` conflicts under heavy parallel task creation; migrating to a dedicated per-project counter row (`SELECT ... FOR UPDATE`) or PostgreSQL sequence would eliminate retries.
