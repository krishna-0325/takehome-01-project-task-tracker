const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');
const { authenticate, requireRole } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { recordHistory } = require('../services/historyService');

const router = express.Router();

const createProjectSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2, 'Project key must be 2-10 characters')
    .max(10, 'Project key must be 2-10 characters')
    .regex(/^[A-Za-z0-9]+$/, 'Project key must be alphanumeric')
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, 'Project name is required').max(120),
  description: z.string().trim().max(2000).optional().default(''),
  ownerId: z.string().uuid().optional(),
  memberIds: z.array(z.string().uuid()).optional().default([]),
});

const updateProjectSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(10)
    .regex(/^[A-Za-z0-9]+$/)
    .transform((v) => v.toUpperCase())
    .optional(),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  ownerId: z.string().uuid().optional(),
});

const addMemberSchema = z.object({
  userId: z.string().uuid('Valid userId is required'),
});

router.use(authenticate);

function formatProject(project) {
  const now = new Date();
  const tasks = project.tasks || [];
  const totalTasks = tasks.length;
  const doneTasks = tasks.filter((t) => t.status === 'DONE').length;
  const openTasks = totalTasks - doneTasks;
  const overdueTasks = tasks.filter(
    (t) => t.status !== 'DONE' && t.dueDate && new Date(t.dueDate) < now
  ).length;

  return {
    id: project.id,
    key: project.key,
    name: project.name,
    description: project.description,
    ownerId: project.ownerId,
    owner: project.owner,
    isArchived: project.isArchived,
    archivedAt: project.archivedAt,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    members: (project.members || []).map((m) => ({
      id: m.user.id,
      name: m.user.name,
      email: m.user.email,
      role: m.user.role,
      jobTitle: m.user.jobTitle,
      joinedAt: m.joinedAt,
    })),
    stats: {
      totalTasks,
      openTasks,
      doneTasks,
      overdueTasks,
    },
  };
}

router.get('/', async (req, res, next) => {
  try {
    const includeArchived = req.query.includeArchived === 'true';
    const archivedOnly = req.query.archived === 'true';
    const search = req.query.search ? String(req.query.search).trim() : '';

    const where = {};

    if (archivedOnly) {
      where.isArchived = true;
    } else if (!includeArchived) {
      where.isArchived = false;
    }

    if (req.user.role === 'MEMBER') {
      where.members = {
        some: { userId: req.user.id },
      };
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { key: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const projects = await prisma.project.findMany({
      where,
      orderBy: [{ isArchived: 'asc' }, { updatedAt: 'desc' }],
      include: {
        owner: {
          select: { id: true, name: true, email: true, role: true },
        },
        members: {
          include: {
            user: {
              select: { id: true, name: true, email: true, role: true, jobTitle: true },
            },
          },
          orderBy: { joinedAt: 'asc' },
        },
        tasks: {
          select: { id: true, status: true, dueDate: true },
        },
      },
    });

    res.json({ projects: projects.map(formatProject) });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const project = await prisma.project.findUnique({
      where: { id: req.params.id },
      include: {
        owner: {
          select: { id: true, name: true, email: true, role: true },
        },
        members: {
          include: {
            user: {
              select: { id: true, name: true, email: true, role: true, jobTitle: true },
            },
          },
          orderBy: { joinedAt: 'asc' },
        },
        tasks: {
          select: { id: true, status: true, dueDate: true },
        },
      },
    });

    if (!project) {
      throw new AppError(404, 'Project not found');
    }

    if (req.user.role === 'MEMBER') {
      const isMember = project.members.some((m) => m.userId === req.user.id);
      if (!isMember) {
        throw new AppError(403, 'You do not have access to this project');
      }
    }

    res.json({ project: formatProject(project) });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requireRole('MANAGER'),
  validateBody(createProjectSchema),
  async (req, res, next) => {
    try {
      const { key, name, description, ownerId, memberIds } = req.body;
      const resolvedOwnerId = ownerId || req.user.id;

      const ownerUser = await prisma.user.findUnique({ where: { id: resolvedOwnerId } });
      if (!ownerUser || !ownerUser.isActive) {
        throw new AppError(400, 'Selected project owner does not exist or is inactive');
      }

      const uniqueMemberIds = Array.from(new Set([resolvedOwnerId, ...memberIds]));
      if (uniqueMemberIds.length > 0) {
        const users = await prisma.user.findMany({
          where: { id: { in: uniqueMemberIds }, isActive: true },
          select: { id: true },
        });
        if (users.length !== uniqueMemberIds.length) {
          throw new AppError(400, 'One or more selected members do not exist or are inactive');
        }
      }

      const created = await prisma.$transaction(async (tx) => {
        const project = await tx.project.create({
          data: {
            key,
            name,
            description,
            ownerId: resolvedOwnerId,
          },
        });

        await tx.projectMember.createMany({
          data: uniqueMemberIds.map((userId) => ({
            projectId: project.id,
            userId,
          })),
        });

        return tx.project.findUnique({
          where: { id: project.id },
          include: {
            owner: { select: { id: true, name: true, email: true, role: true } },
            members: {
              include: {
                user: { select: { id: true, name: true, email: true, role: true, jobTitle: true } },
              },
            },
            tasks: { select: { id: true, status: true, dueDate: true } },
          },
        });
      });

      res.status(201).json({ project: formatProject(created) });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRole('MANAGER'),
  validateBody(updateProjectSchema),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { key, name, description, ownerId } = req.body;

      const existing = await prisma.project.findUnique({ where: { id } });
      if (!existing) {
        throw new AppError(404, 'Project not found');
      }

      if (ownerId) {
        const ownerUser = await prisma.user.findUnique({ where: { id: ownerId } });
        if (!ownerUser || !ownerUser.isActive) {
          throw new AppError(400, 'Selected project owner does not exist or is inactive');
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        await tx.project.update({
          where: { id },
          data: {
            ...(key !== undefined ? { key } : {}),
            ...(name !== undefined ? { name } : {}),
            ...(description !== undefined ? { description } : {}),
            ...(ownerId !== undefined ? { ownerId } : {}),
          },
        });

        if (ownerId) {
          await tx.projectMember.upsert({
            where: { projectId_userId: { projectId: id, userId: ownerId } },
            create: { projectId: id, userId: ownerId },
            update: {},
          });
        }

        return tx.project.findUnique({
          where: { id },
          include: {
            owner: { select: { id: true, name: true, email: true, role: true } },
            members: {
              include: {
                user: { select: { id: true, name: true, email: true, role: true, jobTitle: true } },
              },
            },
            tasks: { select: { id: true, status: true, dueDate: true } },
          },
        });
      });

      res.json({ project: formatProject(updated) });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/:id/archive', requireRole('MANAGER'), async (req, res, next) => {
  try {
    const project = await prisma.project.findUnique({ where: { id: req.params.id } });
    if (!project) {
      throw new AppError(404, 'Project not found');
    }

    const updated = await prisma.project.update({
      where: { id: req.params.id },
      data: { isArchived: true, archivedAt: new Date() },
      include: {
        owner: { select: { id: true, name: true, email: true, role: true } },
        members: {
          include: {
            user: { select: { id: true, name: true, email: true, role: true, jobTitle: true } },
          },
        },
        tasks: { select: { id: true, status: true, dueDate: true } },
      },
    });

    res.json({ project: formatProject(updated) });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/restore', requireRole('MANAGER'), async (req, res, next) => {
  try {
    const project = await prisma.project.findUnique({ where: { id: req.params.id } });
    if (!project) {
      throw new AppError(404, 'Project not found');
    }

    const updated = await prisma.project.update({
      where: { id: req.params.id },
      data: { isArchived: false, archivedAt: null },
      include: {
        owner: { select: { id: true, name: true, email: true, role: true } },
        members: {
          include: {
            user: { select: { id: true, name: true, email: true, role: true, jobTitle: true } },
          },
        },
        tasks: { select: { id: true, status: true, dueDate: true } },
      },
    });

    res.json({ project: formatProject(updated) });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/members',
  requireRole('MANAGER'),
  validateBody(addMemberSchema),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { userId } = req.body;

      const [project, user] = await Promise.all([
        prisma.project.findUnique({ where: { id } }),
        prisma.user.findUnique({ where: { id: userId } }),
      ]);

      if (!project) throw new AppError(404, 'Project not found');
      if (!user || !user.isActive) throw new AppError(404, 'User not found or inactive');

      const existing = await prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId: id, userId } },
      });
      if (existing) {
        throw new AppError(409, `${user.name} is already a member of this project`);
      }

      await prisma.projectMember.create({
        data: { projectId: id, userId },
      });

      const updated = await prisma.project.findUnique({
        where: { id },
        include: {
          owner: { select: { id: true, name: true, email: true, role: true } },
          members: {
            include: {
              user: { select: { id: true, name: true, email: true, role: true, jobTitle: true } },
            },
            orderBy: { joinedAt: 'asc' },
          },
          tasks: { select: { id: true, status: true, dueDate: true } },
        },
      });

      res.status(201).json({ project: formatProject(updated) });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id/members/:userId', requireRole('MANAGER'), async (req, res, next) => {
  try {
    const { id: projectId, userId } = req.params;

    const result = await prisma.$transaction(async (tx) => {
      const project = await tx.project.findUnique({ where: { id: projectId } });
      if (!project) throw new AppError(404, 'Project not found');

      const membership = await tx.projectMember.findUnique({
        where: { projectId_userId: { projectId, userId } },
        include: { user: { select: { id: true, name: true, email: true } } },
      });

      if (!membership) {
        throw new AppError(404, 'User is not a member of this project');
      }

      // Find all tasks in this project currently assigned to this user
      const affectedAssignments = await tx.taskAssignee.findMany({
        where: {
          userId,
          task: { projectId },
        },
        select: {
          id: true,
          taskId: true,
        },
      });

      if (affectedAssignments.length > 0) {
        await tx.taskAssignee.deleteMany({
          where: {
            id: { in: affectedAssignments.map((a) => a.id) },
          },
        });

        await recordHistory(
          tx,
          affectedAssignments.map((a) => ({
            taskId: a.taskId,
            actorId: req.user.id,
            action: 'UNASSIGNED',
            field: 'assignees',
            oldValue: membership.user.name,
            newValue: 'Removed from project',
          }))
        );
      }

      await tx.projectMember.delete({
        where: { projectId_userId: { projectId, userId } },
      });

      return {
        removedUser: membership.user,
        unassignedTaskCount: affectedAssignments.length,
      };
    });

    res.json({
      message: `${result.removedUser.name} removed from project`,
      unassignedTaskCount: result.unassignedTaskCount,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
