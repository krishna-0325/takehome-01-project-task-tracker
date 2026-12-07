const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');
const { authenticate, requireRole } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const taskService = require('../services/taskService');
const { validateDependencyAddition } = require('../services/lifecycleService');
const { recordHistory } = require('../services/historyService');

const router = express.Router();

const createTaskSchema = z.object({
  projectId: z.string().uuid('Valid projectId is required'),
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(200),
  description: z.string().trim().max(5000).optional().default(''),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional().default('MEDIUM'),
  dueDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).nullable().optional(),
  assigneeIds: z.array(z.string().uuid()).optional().default([]),
  blockingTaskIds: z.array(z.string().uuid()).optional().default([]),
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  dueDate: z.string().nullable().optional(),
  assigneeIds: z.array(z.string().uuid()).optional(),
});

const transitionStatusSchema = z.object({
  status: z.enum(['BACKLOG', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED', 'DONE']),
});

const dependencySchema = z.object({
  blockingTaskId: z.string().uuid('Valid blockingTaskId is required'),
});

const commentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty').max(3000),
});

const bulkTaskSchema = z.object({
  taskIds: z.array(z.string().uuid()).min(1, 'Select at least one task').max(100),
  operation: z.enum(['STATUS', 'ASSIGNEES', 'DUE_DATE']),
  status: z.enum(['BACKLOG', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED', 'DONE']).optional(),
  assigneeIds: z.array(z.string().uuid()).optional(),
  mode: z.enum(['SET', 'ADD', 'REMOVE']).optional().default('SET'),
  dueDate: z.string().nullable().optional(),
});

router.use(authenticate);

function normalizeDateInput(val) {
  if (val === null || val === undefined || val === '') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    return new Date(`${val}T23:59:59.000Z`).toISOString();
  }
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(400, 'Invalid due date format');
  }
  return parsed.toISOString();
}

function buildTaskQuery(user, query, options = { forceMyTasks: false }) {
  const {
    search,
    projectId,
    status,
    assigneeId,
    priority,
    overdue,
    includeArchived,
    sortBy = 'updatedAt',
    sortOrder = 'desc',
  } = query;

  const where = {};

  if (projectId) {
    where.projectId = String(projectId);
  } else if (includeArchived !== 'true') {
    where.project = { isArchived: false };
  }

  if (user.role === 'MEMBER') {
    where.project = {
      ...(where.project || {}),
      members: {
        some: { userId: user.id },
      },
    };
  }

  if (options.forceMyTasks) {
    where.assignees = {
      some: { userId: user.id },
    };
  } else if (assigneeId) {
    if (assigneeId === 'unassigned') {
      where.assignees = { none: {} };
    } else {
      where.assignees = {
        some: { userId: String(assigneeId) },
      };
    }
  }

  if (status) {
    const statuses = String(status)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (statuses.length === 1) {
      where.status = statuses[0];
    } else if (statuses.length > 1) {
      where.status = { in: statuses };
    }
  }

  if (priority) {
    const priorities = String(priority)
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (priorities.length === 1) {
      where.priority = priorities[0];
    } else if (priorities.length > 1) {
      where.priority = { in: priorities };
    }
  }

  if (overdue === 'true') {
    where.dueDate = { lt: new Date() };
    if (!where.status) {
      where.status = { not: 'DONE' };
    } else if (typeof where.status === 'string' && where.status === 'DONE') {
      // Cannot be both DONE and overdue
      where.id = '__impossible__';
    } else if (where.status && where.status.in) {
      where.status = { in: where.status.in.filter((s) => s !== 'DONE') };
    }
  }

  if (search && String(search).trim()) {
    const term = String(search).trim();
    where.OR = [
      { title: { contains: term, mode: 'insensitive' } },
      { description: { contains: term, mode: 'insensitive' } },
    ];
  }

  const direction = sortOrder === 'asc' ? 'asc' : 'desc';
  let orderBy;
  if (sortBy === 'dueDate') {
    orderBy = [{ dueDate: { sort: direction, nulls: 'last' } }, { updatedAt: 'desc' }];
  } else if (sortBy === 'priority') {
    orderBy = [{ priority: direction }, { updatedAt: 'desc' }];
  } else {
    orderBy = [{ updatedAt: direction }];
  }

  return { where, orderBy };
}

function escapeCsv(value) {
  const str = value == null ? '' : String(value);
  // Prevent CSV formula injection in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 15));
    const skip = (page - 1) * limit;

    if (req.query.projectId && req.user.role === 'MEMBER') {
      await taskService.assertUserCanAccessProject(prisma, req.user, String(req.query.projectId));
    }

    const { where, orderBy } = buildTaskQuery(req.user, req.query);

    const [total, tasks] = await Promise.all([
      prisma.task.count({ where }),
      prisma.task.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        include: taskService.TASK_INCLUDE,
      }),
    ]);

    res.json({
      tasks: tasks.map(taskService.formatTask),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/my', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const { where, orderBy } = buildTaskQuery(req.user, req.query, { forceMyTasks: true });

    const [total, tasks] = await Promise.all([
      prisma.task.count({ where }),
      prisma.task.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        include: taskService.TASK_INCLUDE,
      }),
    ]);

    res.json({
      tasks: tasks.map(taskService.formatTask),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/export', async (req, res, next) => {
  try {
    const { where, orderBy } = buildTaskQuery(req.user, req.query);

    const tasks = await prisma.task.findMany({
      where,
      orderBy,
      include: taskService.TASK_INCLUDE,
    });

    const formatted = tasks.map(taskService.formatTask);
    const headers = [
      'Code',
      'Project',
      'Title',
      'Description',
      'Status',
      'Priority',
      'Due Date',
      'Overdue',
      'Assignees',
      'Blocked By',
      'Updated At',
    ];

    const rows = formatted.map((t) => [
      t.code,
      `${t.project.name} (${t.project.key})`,
      t.title,
      t.status,
      t.priority,
      t.dueDate ? new Date(t.dueDate).toISOString().split('T')[0] : '',
      t.isOverdue ? 'Yes' : 'No',
      t.assignees.map((a) => a.name).join('; '),
      t.blockedBy.map((b) => `${b.code} [${b.status}]`).join('; '),
      new Date(t.updatedAt).toISOString(),
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCsv).join(','))
      .join('\r\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="tasks-export.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

router.post('/bulk', validateBody(bulkTaskSchema), async (req, res, next) => {
  try {
    const { taskIds, operation, status, assigneeIds, mode, dueDate } = req.body;
    const uniqueTaskIds = Array.from(new Set(taskIds));

    if (operation === 'STATUS' && !status) {
      throw new AppError(400, 'status is required for bulk STATUS operation');
    }
    if (operation === 'ASSIGNEES' && !Array.isArray(assigneeIds)) {
      throw new AppError(400, 'assigneeIds array is required for bulk ASSIGNEES operation');
    }

    let normalizedDueDate;
    if (operation === 'DUE_DATE') {
      if (dueDate === undefined) {
        throw new AppError(400, 'dueDate (or null) is required for bulk DUE_DATE operation');
      }
      normalizedDueDate = normalizeDateInput(dueDate);
    }

    const existingTasks = await prisma.task.findMany({
      where: { id: { in: uniqueTaskIds } },
      select: {
        id: true,
        title: true,
        taskNumber: true,
        project: { select: { key: true } },
      },
    });
    const metaMap = new Map(existingTasks.map((t) => [t.id, t]));

    const results = [];

    for (const taskId of uniqueTaskIds) {
      const meta = metaMap.get(taskId);
      const code = meta ? `${meta.project.key}-${meta.taskNumber}` : null;
      const title = meta ? meta.title : null;

      try {
        let updatedTask;

        if (operation === 'STATUS') {
          updatedTask = await taskService.transitionTaskStatus(req.user, taskId, status);
        } else if (operation === 'ASSIGNEES') {
          if (req.user.role !== 'MANAGER') {
            throw new AppError(403, 'Only managers can bulk-update task assignees');
          }
          updatedTask = await taskService.updateTaskAssignees(
            req.user,
            taskId,
            assigneeIds,
            mode
          );
        } else if (operation === 'DUE_DATE') {
          if (req.user.role !== 'MANAGER') {
            throw new AppError(403, 'Only managers can bulk-update task due dates');
          }
          updatedTask = await taskService.updateTask(req.user, taskId, {
            dueDate: normalizedDueDate,
          });
        }

        results.push({
          taskId,
          code: updatedTask.code,
          title: updatedTask.title,
          success: true,
          task: updatedTask,
        });
      } catch (err) {
        results.push({
          taskId,
          code,
          title,
          success: false,
          error: err.message || 'Operation failed',
        });
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.length - succeeded;

    res.json({
      summary: {
        total: results.length,
        succeeded,
        failed,
      },
      results,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: req.params.id },
      include: taskService.TASK_INCLUDE,
    });

    if (!task) {
      throw new AppError(404, 'Task not found');
    }

    await taskService.assertUserCanAccessProject(prisma, req.user, task.projectId);
    res.json({ task: taskService.formatTask(task) });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole('MANAGER'), validateBody(createTaskSchema), async (req, res, next) => {
  try {
    const payload = {
      ...req.body,
      dueDate: normalizeDateInput(req.body.dueDate),
    };
    const task = await taskService.createTask(req.user, payload);
    res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id',
  requireRole('MANAGER'),
  validateBody(updateTaskSchema),
  async (req, res, next) => {
    try {
      const payload = { ...req.body };
      if (payload.dueDate !== undefined) {
        payload.dueDate = normalizeDateInput(payload.dueDate);
      }
      const task = await taskService.updateTask(req.user, req.params.id, payload);
      res.json({ task });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  validateBody(transitionStatusSchema),
  async (req, res, next) => {
    try {
      const task = await taskService.transitionTaskStatus(
        req.user,
        req.params.id,
        req.body.status
      );
      res.json({ task });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id', requireRole('MANAGER'), async (req, res, next) => {
  try {
    const existing = await prisma.task.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      throw new AppError(404, 'Task not found');
    }
    await prisma.task.delete({ where: { id: req.params.id } });
    res.json({ message: 'Task deleted successfully' });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/dependencies',
  requireRole('MANAGER'),
  validateBody(dependencySchema),
  async (req, res, next) => {
    try {
      const taskId = req.params.id;
      const { blockingTaskId } = req.body;

      const updated = await prisma.$transaction(async (tx) => {
        const task = await tx.task.findUnique({
          where: { id: taskId },
          include: { project: { select: { key: true } } },
        });
        if (!task) {
          throw new AppError(404, 'Task not found');
        }

        const existingDep = await tx.taskDependency.findUnique({
          where: { taskId_blockingTaskId: { taskId, blockingTaskId } },
        });
        if (existingDep) {
          throw new AppError(409, 'This dependency already exists');
        }

        const blockingTask = await validateDependencyAddition(tx, task, blockingTaskId);

        await tx.taskDependency.create({
          data: { taskId, blockingTaskId },
        });

        await recordHistory(tx, {
          taskId,
          actorId: req.user.id,
          action: 'DEPENDENCY_ADDED',
          field: 'dependencies',
          newValue: `${task.project.key}-${blockingTask.taskNumber} (${blockingTask.title})`,
        });

        return tx.task.findUnique({
          where: { id: taskId },
          include: taskService.TASK_INCLUDE,
        });
      });

      res.status(201).json({ task: taskService.formatTask(updated) });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id/dependencies/:blockingTaskId',
  requireRole('MANAGER'),
  async (req, res, next) => {
    try {
      const { id: taskId, blockingTaskId } = req.params;

      const updated = await prisma.$transaction(async (tx) => {
        const dep = await tx.taskDependency.findUnique({
          where: { taskId_blockingTaskId: { taskId, blockingTaskId } },
          include: {
            task: { include: { project: { select: { key: true } } } },
            blockingTask: { select: { taskNumber: true, title: true } },
          },
        });

        if (!dep) {
          throw new AppError(404, 'Dependency not found');
        }

        await tx.taskDependency.delete({
          where: { taskId_blockingTaskId: { taskId, blockingTaskId } },
        });

        await recordHistory(tx, {
          taskId,
          actorId: req.user.id,
          action: 'DEPENDENCY_REMOVED',
          field: 'dependencies',
          oldValue: `${dep.task.project.key}-${dep.blockingTask.taskNumber} (${dep.blockingTask.title})`,
        });

        return tx.task.findUnique({
          where: { id: taskId },
          include: taskService.TASK_INCLUDE,
        });
      });

      res.json({ task: taskService.formatTask(updated) });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id/history', async (req, res, next) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: req.params.id },
      select: { id: true, projectId: true },
    });
    if (!task) {
      throw new AppError(404, 'Task not found');
    }

    await taskService.assertUserCanAccessProject(prisma, req.user, task.projectId);

    const [history, comments] = await Promise.all([
      prisma.taskHistory.findMany({
        where: { taskId: req.params.id },
        orderBy: { createdAt: 'asc' },
        include: {
          actor: { select: { id: true, name: true, email: true, role: true } },
        },
      }),
      prisma.comment.findMany({
        where: { taskId: req.params.id },
        orderBy: { createdAt: 'asc' },
        include: {
          author: { select: { id: true, name: true, email: true, role: true } },
        },
      }),
    ]);

    res.json({ history, comments });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/comments', validateBody(commentSchema), async (req, res, next) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: req.params.id },
      select: { id: true, projectId: true },
    });
    if (!task) {
      throw new AppError(404, 'Task not found');
    }

    await taskService.assertUserCanAccessProject(prisma, req.user, task.projectId);

    const comment = await prisma.$transaction(async (tx) => {
      const created = await tx.comment.create({
        data: {
          taskId: req.params.id,
          authorId: req.user.id,
          body: req.body.body,
        },
        include: {
          author: { select: { id: true, name: true, email: true, role: true } },
        },
      });

      await recordHistory(tx, {
        taskId: req.params.id,
        actorId: req.user.id,
        action: 'COMMENTED',
        field: 'comment',
        newValue: req.body.body,
      });

      return created;
    });

    res.status(201).json({ comment });
  } catch (err) {
    next(err);
  }
});

// Explicit immutability enforcement for history and comments
router.all(['/:id/history', '/:id/history/:entryId'], (req, res, next) => {
  if (['PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next(
      new AppError(403, 'Task history is append-only and cannot be modified or deleted')
    );
  }
  return next();
});

router.all(['/:id/comments', '/:id/comments/:commentId'], (req, res, next) => {
  if (['PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next(
      new AppError(403, 'Task comments are immutable and cannot be modified or deleted')
    );
  }
  return next();
});

module.exports = router;
