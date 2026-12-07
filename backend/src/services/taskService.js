const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');
const {
  getAllowedTransitions,
  validateStatusTransition,
  validateDependencyAddition,
} = require('./lifecycleService');
const { recordHistory, formatDateValue } = require('./historyService');

const TASK_INCLUDE = {
  project: {
    select: { id: true, key: true, name: true, isArchived: true },
  },
  createdBy: {
    select: { id: true, name: true, email: true, role: true },
  },
  assignees: {
    include: {
      user: {
        select: { id: true, name: true, email: true, role: true, jobTitle: true },
      },
    },
    orderBy: { assignedAt: 'asc' },
  },
  blockedBy: {
    include: {
      blockingTask: {
        select: {
          id: true,
          taskNumber: true,
          title: true,
          status: true,
          priority: true,
          project: { select: { key: true } },
        },
      },
    },
  },
  blocking: {
    include: {
      task: {
        select: {
          id: true,
          taskNumber: true,
          title: true,
          status: true,
          priority: true,
          project: { select: { key: true } },
        },
      },
    },
  },
  _count: {
    select: { comments: true },
  },
};

function formatTask(task) {
  const now = new Date();
  const isOverdue = Boolean(
    task.dueDate && task.status !== 'DONE' && new Date(task.dueDate) < now
  );

  return {
    id: task.id,
    code: `${task.project.key}-${task.taskNumber}`,
    taskNumber: task.taskNumber,
    projectId: task.projectId,
    project: task.project,
    title: task.title,
    description: task.description,
    priority: task.priority,
    status: task.status,
    previousStatus: task.previousStatus,
    allowedTransitions: getAllowedTransitions(task),
    dueDate: task.dueDate,
    dueDateVersion: task.dueDateVersion,
    isOverdue,
    completedAt: task.completedAt,
    createdById: task.createdById,
    createdBy: task.createdBy,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    assignees: (task.assignees || []).map((a) => ({
      id: a.user.id,
      name: a.user.name,
      email: a.user.email,
      role: a.user.role,
      jobTitle: a.user.jobTitle,
      assignedAt: a.assignedAt,
    })),
    blockedBy: (task.blockedBy || []).map((d) => ({
      id: d.blockingTask.id,
      code: `${d.blockingTask.project.key}-${d.blockingTask.taskNumber}`,
      title: d.blockingTask.title,
      status: d.blockingTask.status,
      priority: d.blockingTask.priority,
    })),
    blocking: (task.blocking || []).map((d) => ({
      id: d.task.id,
      code: `${d.task.project.key}-${d.task.taskNumber}`,
      title: d.task.title,
      status: d.task.status,
      priority: d.task.priority,
    })),
    commentCount: task._count?.comments ?? 0,
  };
}

async function assertUserCanAccessProject(tx, user, projectId) {
  const project = await tx.project.findUnique({
    where: { id: projectId },
    select: { id: true, key: true, name: true, isArchived: true },
  });
  if (!project) {
    throw new AppError(404, 'Project not found');
  }
  if (user.role === 'MEMBER') {
    const membership = await tx.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: user.id } },
    });
    if (!membership) {
      throw new AppError(403, 'You do not have access to this project');
    }
  }
  return project;
}

async function validateProjectMembers(tx, projectId, userIds) {
  const uniqueIds = Array.from(new Set(userIds));
  if (uniqueIds.length === 0) return [];

  const members = await tx.projectMember.findMany({
    where: {
      projectId,
      userId: { in: uniqueIds },
    },
    include: {
      user: { select: { id: true, name: true, isActive: true } },
    },
  });

  if (members.length !== uniqueIds.length) {
    const foundIds = new Set(members.map((m) => m.userId));
    const invalidIds = uniqueIds.filter((id) => !foundIds.has(id));
    throw new AppError(
      400,
      `Only members of this project can be assigned to its tasks (invalid user IDs: ${invalidIds.join(', ')})`
    );
  }

  const inactive = members.filter((m) => !m.user.isActive);
  if (inactive.length > 0) {
    throw new AppError(
      400,
      `Inactive user(s) cannot be assigned: ${inactive.map((m) => m.user.name).join(', ')}`
    );
  }

  return members.map((m) => m.user);
}

async function createTask(actor, data) {
  const { projectId, title, description, priority, dueDate, assigneeIds = [], blockingTaskIds = [] } = data;

  const task = await prisma.$transaction(async (tx) => {
    const project = await tx.project.findUnique({ where: { id: projectId } });
    if (!project) {
      throw new AppError(404, 'Project not found');
    }
    if (project.isArchived) {
      throw new AppError(400, 'Cannot create tasks inside an archived project');
    }

    const assignedUsers = await validateProjectMembers(tx, projectId, assigneeIds);

    const maxTask = await tx.task.aggregate({
      where: { projectId },
      _max: { taskNumber: true },
    });
    const nextNumber = (maxTask._max.taskNumber || 0) + 1;

    const parsedDueDate = dueDate ? new Date(dueDate) : null;

    const created = await tx.task.create({
      data: {
        projectId,
        taskNumber: nextNumber,
        title,
        description: description || '',
        priority: priority || 'MEDIUM',
        status: 'BACKLOG',
        dueDate: parsedDueDate,
        createdById: actor.id,
      },
    });

    if (assignedUsers.length > 0) {
      await tx.taskAssignee.createMany({
        data: assignedUsers.map((u) => ({
          taskId: created.id,
          userId: u.id,
        })),
      });
    }

    const uniqueBlockers = Array.from(new Set(blockingTaskIds));
    for (const blockerId of uniqueBlockers) {
      const blockingTask = await validateDependencyAddition(tx, created, blockerId);
      await tx.taskDependency.create({
        data: {
          taskId: created.id,
          blockingTaskId: blockerId,
        },
      });
      await recordHistory(tx, {
        taskId: created.id,
        actorId: actor.id,
        action: 'DEPENDENCY_ADDED',
        field: 'dependencies',
        newValue: `${project.key}-${blockingTask.taskNumber} (${blockingTask.title})`,
      });
    }

    const historyEntries = [
      {
        taskId: created.id,
        actorId: actor.id,
        action: 'CREATED',
        field: 'status',
        newValue: 'BACKLOG',
      },
    ];

    for (const u of assignedUsers) {
      historyEntries.push({
        taskId: created.id,
        actorId: actor.id,
        action: 'ASSIGNED',
        field: 'assignees',
        newValue: u.name,
      });
    }

    await recordHistory(tx, historyEntries);

    return tx.task.findUnique({
      where: { id: created.id },
      include: TASK_INCLUDE,
    });
  });

  return formatTask(task);
}

async function updateTask(actor, taskId, data) {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.task.findUnique({
      where: { id: taskId },
      include: {
        project: true,
        assignees: {
          include: { user: { select: { id: true, name: true } } },
        },
      },
    });

    if (!existing) {
      throw new AppError(404, 'Task not found');
    }

    const historyEntries = [];
    const updateData = {};

    if (data.title !== undefined && data.title !== existing.title) {
      updateData.title = data.title;
      historyEntries.push({
        taskId,
        actorId: actor.id,
        action: 'FIELD_UPDATED',
        field: 'title',
        oldValue: existing.title,
        newValue: data.title,
      });
    }

    if (data.description !== undefined && data.description !== existing.description) {
      updateData.description = data.description;
      historyEntries.push({
        taskId,
        actorId: actor.id,
        action: 'FIELD_UPDATED',
        field: 'description',
        oldValue: existing.description || '(empty)',
        newValue: data.description || '(empty)',
      });
    }

    if (data.priority !== undefined && data.priority !== existing.priority) {
      updateData.priority = data.priority;
      historyEntries.push({
        taskId,
        actorId: actor.id,
        action: 'FIELD_UPDATED',
        field: 'priority',
        oldValue: existing.priority,
        newValue: data.priority,
      });
    }

    if (data.dueDate !== undefined) {
      const nextDueDate = data.dueDate ? new Date(data.dueDate) : null;
      const oldTime = existing.dueDate ? existing.dueDate.getTime() : null;
      const newTime = nextDueDate ? nextDueDate.getTime() : null;

      if (oldTime !== newTime) {
        updateData.dueDate = nextDueDate;
        // Increment dueDateVersion so any dismissed overdue alerts reappear automatically
        updateData.dueDateVersion = existing.dueDateVersion + 1;
        historyEntries.push({
          taskId,
          actorId: actor.id,
          action: 'FIELD_UPDATED',
          field: 'dueDate',
          oldValue: formatDateValue(existing.dueDate) || 'None',
          newValue: formatDateValue(nextDueDate) || 'None',
        });
      }
    }

    if (Object.keys(updateData).length > 0) {
      await tx.task.update({
        where: { id: taskId },
        data: updateData,
      });
    }

    if (data.assigneeIds !== undefined) {
      const uniqueTargetIds = Array.from(new Set(data.assigneeIds));
      const validUsers = await validateProjectMembers(tx, existing.projectId, uniqueTargetIds);

      const currentIds = new Set(existing.assignees.map((a) => a.userId));
      const targetIds = new Set(uniqueTargetIds);

      const toAdd = validUsers.filter((u) => !currentIds.has(u.id));
      const toRemove = existing.assignees.filter((a) => !targetIds.has(a.userId));

      if (toAdd.length > 0) {
        await tx.taskAssignee.createMany({
          data: toAdd.map((u) => ({ taskId, userId: u.id })),
        });
        for (const u of toAdd) {
          historyEntries.push({
            taskId,
            actorId: actor.id,
            action: 'ASSIGNED',
            field: 'assignees',
            newValue: u.name,
          });
        }
      }

      if (toRemove.length > 0) {
        await tx.taskAssignee.deleteMany({
          where: {
            taskId,
            userId: { in: toRemove.map((a) => a.userId) },
          },
        });
        for (const a of toRemove) {
          historyEntries.push({
            taskId,
            actorId: actor.id,
            action: 'UNASSIGNED',
            field: 'assignees',
            oldValue: a.user.name,
          });
        }
      }
    }

    if (historyEntries.length > 0) {
      await recordHistory(tx, historyEntries);
    }

    return tx.task.findUnique({
      where: { id: taskId },
      include: TASK_INCLUDE,
    });
  });

  return formatTask(updated);
}

async function transitionTaskStatus(actor, taskId, targetStatus) {
  const updated = await prisma.$transaction(async (tx) => {
    const task = await tx.task.findUnique({
      where: { id: taskId },
      include: {
        project: { select: { id: true, key: true, isArchived: true } },
        blockedBy: {
          include: {
            blockingTask: {
              select: { id: true, taskNumber: true, title: true, status: true },
            },
          },
        },
      },
    });

    if (!task) {
      throw new AppError(404, 'Task not found');
    }

    if (actor.role === 'MEMBER') {
      const membership = await tx.projectMember.findUnique({
        where: { projectId_userId: { projectId: task.projectId, userId: actor.id } },
      });
      if (!membership) {
        throw new AppError(403, 'You are not a member of this task’s project');
      }
    }

    const blockingTasks = task.blockedBy.map((d) => d.blockingTask);
    const transitionData = validateStatusTransition(
      task,
      targetStatus,
      blockingTasks,
      task.project.key
    );

    await tx.task.update({
      where: { id: taskId },
      data: transitionData,
    });

    await recordHistory(tx, {
      taskId,
      actorId: actor.id,
      action: 'STATUS_CHANGED',
      field: 'status',
      oldValue: task.status,
      newValue: targetStatus,
    });

    return tx.task.findUnique({
      where: { id: taskId },
      include: TASK_INCLUDE,
    });
  });

  return formatTask(updated);
}

async function updateTaskAssignees(actor, taskId, assigneeIds, mode = 'SET') {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.task.findUnique({
      where: { id: taskId },
      include: {
        assignees: {
          include: { user: { select: { id: true, name: true } } },
        },
      },
    });

    if (!existing) {
      throw new AppError(404, 'Task not found');
    }

    const uniqueIds = Array.from(new Set(assigneeIds));
    const currentIds = new Set(existing.assignees.map((a) => a.userId));
    let targetIds;

    if (mode === 'ADD') {
      targetIds = Array.from(new Set([...currentIds, ...uniqueIds]));
    } else if (mode === 'REMOVE') {
      const removeSet = new Set(uniqueIds);
      targetIds = Array.from(currentIds).filter((id) => !removeSet.has(id));
    } else {
      targetIds = uniqueIds;
    }

    const validUsers = await validateProjectMembers(tx, existing.projectId, targetIds);
    const targetSet = new Set(targetIds);

    const toAdd = validUsers.filter((u) => !currentIds.has(u.id));
    const toRemove = existing.assignees.filter((a) => !targetSet.has(a.userId));

    const historyEntries = [];

    if (toAdd.length > 0) {
      await tx.taskAssignee.createMany({
        data: toAdd.map((u) => ({ taskId, userId: u.id })),
      });
      for (const u of toAdd) {
        historyEntries.push({
          taskId,
          actorId: actor.id,
          action: 'ASSIGNED',
          field: 'assignees',
          newValue: u.name,
        });
      }
    }

    if (toRemove.length > 0) {
      await tx.taskAssignee.deleteMany({
        where: {
          taskId,
          userId: { in: toRemove.map((a) => a.userId) },
        },
      });
      for (const a of toRemove) {
        historyEntries.push({
          taskId,
          actorId: actor.id,
          action: 'UNASSIGNED',
          field: 'assignees',
          oldValue: a.user.name,
        });
      }
    }

    if (historyEntries.length > 0) {
      await recordHistory(tx, historyEntries);
    }

    return tx.task.findUnique({
      where: { id: taskId },
      include: TASK_INCLUDE,
    });
  });

  return formatTask(updated);
}

module.exports = {
  TASK_INCLUDE,
  formatTask,
  assertUserCanAccessProject,
  validateProjectMembers,
  createTask,
  updateTask,
  transitionTaskStatus,
  updateTaskAssignees,
};
