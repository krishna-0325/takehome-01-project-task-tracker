const express = require('express');
const prisma = require('../config/prisma');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

function getWeekBuckets(weeks = 8) {
  const now = new Date();
  // Start of current UTC week (Monday)
  const day = now.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const currentWeekStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + diffToMonday)
  );

  const buckets = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = new Date(currentWeekStart);
    start.setUTCDate(start.getUTCDate() - i * 7);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 7);
    const label = start.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    buckets.push({ weekStart: start, weekEnd: end, weekLabel: label, completed: 0 });
  }
  return buckets;
}

router.get('/', async (req, res, next) => {
  try {
    const now = new Date();
    const startOfToday = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    );
    const sevenDaysAhead = new Date(startOfToday);
    sevenDaysAhead.setUTCDate(sevenDaysAhead.getUTCDate() + 7);
    sevenDaysAhead.setUTCHours(23, 59, 59, 999);

    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 7);

    const projectWhere = {
      isArchived: false,
      ...(req.user.role === 'MEMBER'
        ? { members: { some: { userId: req.user.id } } }
        : {}),
    };

    const taskWhere = {
      project: projectWhere,
    };

    const [
      statusGroups,
      overdueCount,
      dueThisWeekCount,
      completedThisWeekCount,
      myOpenCount,
      myOverdueCount,
      myDueThisWeekCount,
      myCompletedThisWeekCount,
      completedLast8Weeks,
      projects,
      assigneesWithTasks,
      recentHistory,
    ] = await Promise.all([
      prisma.task.groupBy({
        by: ['status'],
        where: taskWhere,
        _count: { _all: true },
      }),
      prisma.task.count({
        where: {
          ...taskWhere,
          status: { not: 'DONE' },
          dueDate: { lt: now },
        },
      }),
      prisma.task.count({
        where: {
          ...taskWhere,
          status: { not: 'DONE' },
          dueDate: { gte: startOfToday, lte: sevenDaysAhead },
        },
      }),
      prisma.task.count({
        where: {
          ...taskWhere,
          status: 'DONE',
          completedAt: { gte: sevenDaysAgo },
        },
      }),
      // Personal KPIs (useful for Member Dashboard and Manager quick view)
      prisma.task.count({
        where: {
          ...taskWhere,
          status: { not: 'DONE' },
          assignees: { some: { userId: req.user.id } },
        },
      }),
      prisma.task.count({
        where: {
          ...taskWhere,
          status: { not: 'DONE' },
          dueDate: { lt: now },
          assignees: { some: { userId: req.user.id } },
        },
      }),
      prisma.task.count({
        where: {
          ...taskWhere,
          status: { not: 'DONE' },
          dueDate: { gte: startOfToday, lte: sevenDaysAhead },
          assignees: { some: { userId: req.user.id } },
        },
      }),
      prisma.task.count({
        where: {
          ...taskWhere,
          status: 'DONE',
          completedAt: { gte: sevenDaysAgo },
          assignees: { some: { userId: req.user.id } },
        },
      }),
      prisma.task.findMany({
        where: {
          ...taskWhere,
          status: 'DONE',
          completedAt: { not: null },
        },
        select: { completedAt: true },
      }),
      prisma.project.findMany({
        where: projectWhere,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          key: true,
          name: true,
          owner: { select: { id: true, name: true } },
          _count: { select: { members: true } },
          tasks: {
            select: { status: true, dueDate: true },
          },
        },
      }),
      prisma.user.findMany({
        where: {
          isActive: true,
          ...(req.user.role === 'MEMBER'
            ? {
                projectMemberships: {
                  some: { project: projectWhere },
                },
              }
            : {}),
        },
        select: {
          id: true,
          name: true,
          role: true,
          jobTitle: true,
          taskAssignments: {
            where: { task: taskWhere },
            select: {
              task: {
                select: { status: true, dueDate: true },
              },
            },
          },
        },
      }),
      prisma.taskHistory.findMany({
        where: { task: taskWhere },
        orderBy: { createdAt: 'desc' },
        take: 15,
        include: {
          actor: { select: { id: true, name: true, role: true } },
          task: {
            select: {
              id: true,
              taskNumber: true,
              title: true,
              project: { select: { key: true } },
            },
          },
        },
      }),
    ]);

    const statusOrder = ['BACKLOG', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED', 'DONE'];
    const statusLabels = {
      BACKLOG: 'Backlog',
      IN_PROGRESS: 'In Progress',
      IN_REVIEW: 'In Review',
      BLOCKED: 'Blocked',
      DONE: 'Done',
    };
    const statusMap = new Map(statusGroups.map((g) => [g.status, g._count._all]));
    const tasksByStatus = statusOrder.map((status) => ({
      status,
      label: statusLabels[status],
      count: statusMap.get(status) || 0,
    }));

    const openTasksCount = tasksByStatus
      .filter((s) => s.status !== 'DONE')
      .reduce((acc, s) => acc + s.count, 0);

    const weekBuckets = getWeekBuckets(8);
    for (const item of completedLast8Weeks) {
      if (!item.completedAt) continue;
      const t = item.completedAt.getTime();
      for (const bucket of weekBuckets) {
        if (t >= bucket.weekStart.getTime() && t < bucket.weekEnd.getTime()) {
          bucket.completed += 1;
          break;
        }
      }
    }
    const completionTrend = weekBuckets.map((b) => ({
      weekLabel: b.weekLabel,
      completed: b.completed,
    }));

    const tasksByAssignee = assigneesWithTasks
      .map((u) => {
        const counts = {
          BACKLOG: 0,
          IN_PROGRESS: 0,
          IN_REVIEW: 0,
          BLOCKED: 0,
          DONE: 0,
        };
        let overdue = 0;
        for (const ta of u.taskAssignments) {
          counts[ta.task.status] = (counts[ta.task.status] || 0) + 1;
          if (ta.task.status !== 'DONE' && ta.task.dueDate && ta.task.dueDate < now) {
            overdue += 1;
          }
        }
        const total = u.taskAssignments.length;
        const open = total - counts.DONE;
        return {
          userId: u.id,
          name: u.name,
          jobTitle: u.jobTitle,
          openCount: open,
          doneCount: counts.DONE,
          overdueCount: overdue,
          totalCount: total,
          ...counts,
        };
      })
      .filter((u) => u.totalCount > 0 || u.openCount > 0)
      .sort((a, b) => b.openCount - a.openCount);

    const projectOverview = projects.map((p) => {
      const total = p.tasks.length;
      const done = p.tasks.filter((t) => t.status === 'DONE').length;
      const open = total - done;
      const overdue = p.tasks.filter(
        (t) => t.status !== 'DONE' && t.dueDate && t.dueDate < now
      ).length;
      return {
        id: p.id,
        key: p.key,
        name: p.name,
        ownerName: p.owner.name,
        memberCount: p._count.members,
        totalTasks: total,
        openTasks: open,
        doneTasks: done,
        overdueTasks: overdue,
        progressPct: total > 0 ? Math.round((done / total) * 100) : 0,
      };
    });

    res.json({
      scope: req.user.role === 'MANAGER' ? 'PORTFOLIO' : 'MEMBER',
      kpis: {
        openTasks: openTasksCount,
        overdueTasks: overdueCount,
        dueThisWeek: dueThisWeekCount,
        completedThisWeek: completedThisWeekCount,
      },
      personalKpis: {
        openTasks: myOpenCount,
        overdueTasks: myOverdueCount,
        dueThisWeek: myDueThisWeekCount,
        completedThisWeek: myCompletedThisWeekCount,
      },
      tasksByStatus,
      tasksByAssignee,
      completionTrend,
      workloadDistribution: tasksByAssignee,
      projectOverview,
      recentActivity: recentHistory.map((h) => ({
        id: h.id,
        taskId: h.taskId,
        taskCode: `${h.task.project.key}-${h.task.taskNumber}`,
        taskTitle: h.task.title,
        actor: h.actor,
        action: h.action,
        field: h.field,
        oldValue: h.oldValue,
        newValue: h.newValue,
        createdAt: h.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
