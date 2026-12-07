const express = require('express');
const bcrypt = require('bcrypt');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');
const { authenticate, requireRole } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');

const router = express.Router();

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(6).max(128),
  role: z.enum(['MANAGER', 'MEMBER']).default('MEMBER'),
  jobTitle: z.string().trim().max(80).optional(),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role: z.enum(['MANAGER', 'MEMBER']).optional(),
  jobTitle: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().optional(),
});

router.use(authenticate);

// List users: Managers get full team stats; Members get active directory of colleagues
router.get('/', async (req, res, next) => {
  try {
    if (req.user.role === 'MANAGER') {
      const users = await prisma.user.findMany({
        orderBy: [{ role: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          jobTitle: true,
          isActive: true,
          createdAt: true,
          _count: {
            select: {
              projectMemberships: true,
              taskAssignments: true,
            },
          },
          taskAssignments: {
            where: {
              task: {
                status: { not: 'DONE' },
                project: { isArchived: false },
              },
            },
            select: { id: true },
          },
        },
      });

      return res.json({
        users: users.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          jobTitle: u.jobTitle,
          isActive: u.isActive,
          createdAt: u.createdAt,
          projectCount: u._count.projectMemberships,
          totalTaskCount: u._count.taskAssignments,
          openTaskCount: u.taskAssignments.length,
        })),
      });
    }

    // Members only see active colleagues in shared projects (or active team members for filtering)
    const users = await prisma.user.findMany({
      where: {
        isActive: true,
        projectMemberships: {
          some: {
            project: {
              isArchived: false,
              members: {
                some: { userId: req.user.id },
              },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        jobTitle: true,
      },
    });

    return res.json({ users });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole('MANAGER'), validateBody(createUserSchema), async (req, res, next) => {
  try {
    const { name, email, password, role, jobTitle } = req.body;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError(409, 'A user with this email already exists');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role,
        jobTitle: jobTitle || (role === 'MANAGER' ? 'Project Manager' : 'Team Member'),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        jobTitle: true,
        isActive: true,
        createdAt: true,
      },
    });

    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id',
  requireRole('MANAGER'),
  validateBody(updateUserSchema),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { name, role, jobTitle, isActive } = req.body;

      if (id === req.user.id && isActive === false) {
        throw new AppError(400, 'You cannot deactivate your own account');
      }
      if (id === req.user.id && role && role !== 'MANAGER') {
        throw new AppError(400, 'You cannot demote your own manager account');
      }

      const updated = await prisma.user.update({
        where: { id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(role !== undefined ? { role } : {}),
          ...(jobTitle !== undefined ? { jobTitle } : {}),
          ...(isActive !== undefined ? { isActive } : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          jobTitle: true,
          isActive: true,
          createdAt: true,
        },
      });

      res.json({ user: updated });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
