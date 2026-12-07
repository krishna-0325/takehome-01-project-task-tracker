const { AppError } = require('../utils/errors');

const STATUS_LABELS = {
  BACKLOG: 'Backlog',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  BLOCKED: 'Blocked',
  DONE: 'Done',
};

function getAllowedTransitions(task) {
  switch (task.status) {
    case 'BACKLOG':
      return ['IN_PROGRESS'];
    case 'IN_PROGRESS':
      return ['IN_REVIEW', 'BLOCKED'];
    case 'IN_REVIEW':
      return ['DONE', 'BLOCKED'];
    case 'BLOCKED':
      return task.previousStatus ? [task.previousStatus] : ['IN_PROGRESS'];
    case 'DONE':
      return ['IN_REVIEW'];
    default:
      return [];
  }
}

function validateStatusTransition(task, targetStatus, blockingTasks = [], projectKey = '') {
  if (task.status === targetStatus) {
    throw new AppError(400, `Task is already in ${targetStatus}`);
  }

  const allowed = getAllowedTransitions(task);

  if (!allowed.includes(targetStatus)) {
    if (task.status === 'BACKLOG' && targetStatus === 'DONE') {
      throw new AppError(
        400,
        'Cannot move a task directly from BACKLOG to DONE. Tasks must progress through BACKLOG -> IN_PROGRESS -> IN_REVIEW -> DONE.'
      );
    }
    if (task.status === 'BLOCKED') {
      throw new AppError(
        400,
        `A BLOCKED task can only be restored to its previous status (${task.previousStatus || 'IN_PROGRESS'}), not ${targetStatus}.`
      );
    }
    if (task.status === 'DONE' && targetStatus !== 'IN_REVIEW') {
      throw new AppError(
        400,
        `A DONE task can only be reopened to IN_REVIEW, not moved to ${targetStatus}.`
      );
    }
    throw new AppError(
      400,
      `Invalid status transition from ${task.status} to ${targetStatus}. Allowed transitions: ${allowed.join(', ')}.`
    );
  }

  if (targetStatus === 'DONE' && blockingTasks.length > 0) {
    const incompleteBlockers = blockingTasks.filter((b) => b.status !== 'DONE');
    if (incompleteBlockers.length > 0) {
      const prefix = projectKey ? `${projectKey}-` : '#';
      const list = incompleteBlockers
        .map((b) => `${prefix}${b.taskNumber} "${b.title}" (${b.status})`)
        .join(', ');
      throw new AppError(
        400,
        `Cannot mark task as DONE while blocking task(s) remain incomplete: ${list}`
      );
    }
  }

  let nextPreviousStatus = null;
  let nextCompletedAt = task.completedAt;

  if (targetStatus === 'BLOCKED') {
    nextPreviousStatus = task.status;
  } else if (task.status === 'BLOCKED') {
    nextPreviousStatus = null;
  }

  if (targetStatus === 'DONE') {
    nextCompletedAt = new Date();
  } else if (task.status === 'DONE' && targetStatus === 'IN_REVIEW') {
    nextCompletedAt = null;
  }

  return {
    status: targetStatus,
    previousStatus: nextPreviousStatus,
    completedAt: nextCompletedAt,
  };
}

/**
 * Validates that adding blockingTaskId as a blocker of taskId:
 * 1. Is not a self-dependency
 * 2. Both tasks belong to the same project
 * 3. Does not create a circular dependency chain
 */
async function validateDependencyAddition(tx, task, blockingTaskId) {
  if (task.id === blockingTaskId) {
    throw new AppError(400, 'A task cannot depend on itself');
  }

  const blockingTask = await tx.task.findUnique({
    where: { id: blockingTaskId },
    select: { id: true, projectId: true, taskNumber: true, title: true, status: true },
  });

  if (!blockingTask) {
    throw new AppError(404, 'Blocking task not found');
  }

  if (blockingTask.projectId !== task.projectId) {
    throw new AppError(400, 'Dependencies can only be created between tasks in the same project');
  }

  // Load all dependencies within this project to detect direct or multi-hop cycles.
  const projectDeps = await tx.taskDependency.findMany({
    where: {
      task: { projectId: task.projectId },
    },
    select: {
      taskId: true,
      blockingTaskId: true,
    },
  });

  // Adjacency list: taskId -> [blockingTaskIds]
  const adj = new Map();
  for (const dep of projectDeps) {
    if (!adj.has(dep.taskId)) adj.set(dep.taskId, []);
    adj.get(dep.taskId).push(dep.blockingTaskId);
  }

  // If task.id is reachable from blockingTaskId via existing blocking edges,
  // adding (task.id -> blockingTaskId) would create a cycle.
  const visited = new Set();
  const queue = [blockingTaskId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === task.id) {
      throw new AppError(400, 'Circular dependency detected: this dependency would create a cycle');
    }
    if (visited.has(current)) continue;
    visited.add(current);
    const blockers = adj.get(current) || [];
    for (const nextId of blockers) {
      if (!visited.has(nextId)) {
        queue.push(nextId);
      }
    }
  }

  return blockingTask;
}

module.exports = {
  STATUS_LABELS,
  getAllowedTransitions,
  validateStatusTransition,
  validateDependencyAddition,
};
