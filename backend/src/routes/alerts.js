const express = require('express');
const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

async function getOverdueAlertsForUser(user) {
  const now = new Date();

  const where = {
    status: { not: 'DONE' },
    dueDate: { lt: now },
    project: { isArchived: false },
  };

  if (user.role === 'MEMBER') {
    where.assignees = {
      some: { userId: user.id },
    };
  }

  const overdueTasks = await prisma.task.findMany({
    where,
    orderBy: { dueDate: 'asc' },
    include: {
      project: { select: { id: true, key: true, name: true } },
      assignees: {
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });

  const taskIds = overdueTasks.map((t) => t.id);
  const dismissals =
    taskIds.length > 0
      ? await prisma.alertDismissal.findMany({
          where: {
            userId: user.id,
            taskId: { in: taskIds },
          },
        })
      : [];

  const dismissalMap = new Map(dismissals.map((d) => [d.taskId, d]));

  const alerts = overdueTasks.map((task) => {
    const isAssignedToMe = task.assignees.some((a) => a.userId === user.id);
    const dismissal = dismissalMap.get(task.id);
    const isDismissed = Boolean(
      dismissal && dismissal.dueDateVersion === task.dueDateVersion
    );
    const msOverdue = now.getTime() - new Date(task.dueDate).getTime();
    const daysOverdue = Math.max(1, Math.ceil(msOverdue / (1000 * 60 * 60 * 24)));

    return {
      taskId: task.id,
      code: `${task.project.key}-${task.taskNumber}`,
      title: task.title,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate,
      dueDateVersion: task.dueDateVersion,
      daysOverdue,
      project: task.project,
      assignees: task.assignees.map((a) => a.user),
      isAssignedToMe,
      canDismiss: isAssignedToMe,
      isDismissed,
      dismissedAt: isDismissed ? dismissal.dismissedAt : null,
      wasPreviouslyDismissedForOldDate: Boolean(
        dismissal && dismissal.dueDateVersion !== task.dueDateVersion
      ),
    };
  });

  const activeAlerts = alerts.filter((a) => !a.isDismissed);

  return {
    activeCount: activeAlerts.length,
    dismissedCount: alerts.length - activeAlerts.length,
    totalOverdue: alerts.length,
    alerts,
  };
}

router.get('/', async (req, res, next) => {
  try {
    const result = await getOverdueAlertsForUser(req.user);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/count', async (req, res, next) => {
  try {
    const result = await getOverdueAlertsForUser(req.user);
    res.json({ count: result.activeCount });
  } catch (err) {
    next(err);
  }
});

router.post('/:taskId/dismiss', async (req, res, next) => {
  try {
    const { taskId } = req.params;
    const now = new Date();

    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        assignees: { select: { userId: true } },
      },
    });

    if (!task) {
      throw new AppError(404, 'Task not found');
    }

    const isAssigned = task.assignees.some((a) => a.userId === req.user.id);
    if (!isAssigned) {
      throw new AppError(403, 'You can only dismiss overdue alerts for tasks assigned to you');
    }

    if (task.status === 'DONE' || !task.dueDate || new Date(task.dueDate) >= now) {
      throw new AppError(400, 'This task is not currently overdue');
    }

    const dismissal = await prisma.alertDismissal.upsert({
      where: {
        taskId_userId: {
          taskId,
          userId: req.user.id,
        },
      },
      create: {
        taskId,
        userId: req.user.id,
        dueDateVersion: task.dueDateVersion,
        dismissedDueDate: task.dueDate,
        dismissedAt: now,
      },
      update: {
        dueDateVersion: task.dueDateVersion,
        dismissedDueDate: task.dueDate,
        dismissedAt: now,
      },
    });

    res.json({
      message: 'Overdue alert dismissed',
      dismissal,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
