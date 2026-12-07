require('dotenv').config();
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

function daysFromNow(days) {
  const d = new Date();
  d.setUTCHours(17, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

async function main() {
  console.log('Seeding TaskFlow database...');

  // Clean existing data in dependency order for idempotent re-seeding
  await prisma.alertDismissal.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.taskHistory.deleteMany();
  await prisma.taskDependency.deleteMany();
  await prisma.taskAssignee.deleteMany();
  await prisma.task.deleteMany();
  await prisma.projectMember.deleteMany();
  await prisma.project.deleteMany();
  await prisma.user.deleteMany();

  const managerHash = await bcrypt.hash('Manager123!', 10);
  const memberHash = await bcrypt.hash('Member123!', 10);

  const elena = await prisma.user.create({
    data: {
      name: 'Krishna Chauhan',
      email: 'manager@taskflow.dev',
      passwordHash: managerHash,
      role: 'MANAGER',
      jobTitle: 'Delivery Director',
    },
  });

  const membersData = [
    { name: 'Mayank Singh', email: 'mayank@taskflow.dev', jobTitle: 'Senior Backend Engineer' },
    { name: 'Dev Tomar', email: 'dev@taskflow.dev', jobTitle: 'Frontend Engineer' },
    { name: 'Sahil Singh', email: 'sahil@taskflow.dev', jobTitle: 'Product Designer' },
    { name: 'Sunny Chaudhary', email: 'sunny@taskflow.dev', jobTitle: 'QA Lead' },
    { name: 'Rohan Verma', email: 'rohan@taskflow.dev', jobTitle: 'DevOps Engineer' },
    { name: 'Ananya Sharma', email: 'ananya@taskflow.dev', jobTitle: 'Data Analyst' },
  ];

  const memberUsers = {};
  for (const m of membersData) {
    const user = await prisma.user.create({
      data: {
        name: m.name,
        email: m.email,
        passwordHash: memberHash,
        role: 'MEMBER',
        jobTitle: m.jobTitle,
      },
    });
    memberUsers[m.email.split('@')[0]] = user;
  }

  const {
    mayank: alex,
    dev: priya,
    sahil: marcus,
    sunny: sofia,
    rohan: david,
    ananya: hannah,
  } = memberUsers;

  const projectsSpec = [
    {
      key: 'ACME',
      name: 'Acme Client Portal Redesign',
      description: 'Modernize the self-service client portal with SSO, invoice downloads, and live ticket tracking.',
      ownerId: elena.id,
      isArchived: false,
      memberIds: [elena.id, alex.id, priya.id, marcus.id, sofia.id],
    },
    {
      key: 'FINX',
      name: 'Finex Billing & Ledger API',
      description: 'Build double-entry reconciliation endpoints, webhook retries, and audit export.',
      ownerId: elena.id,
      isArchived: false,
      memberIds: [elena.id, alex.id, david.id, sofia.id],
    },
    {
      key: 'NOVA',
      name: 'Nova Mobile Onboarding',
      description: 'Reduce new customer onboarding drop-off with progressive KYC steps and biometric login.',
      ownerId: elena.id,
      isArchived: false,
      memberIds: [elena.id, priya.id, marcus.id, hannah.id],
    },
    {
      key: 'DATA',
      name: 'Warehouse Analytics Pipeline',
      description: 'Consolidate daily billing and product telemetry into reporting marts.',
      ownerId: elena.id,
      isArchived: false,
      memberIds: [elena.id, alex.id, david.id, hannah.id],
    },
    {
      key: 'LEG',
      name: 'Legacy CRM Migration',
      description: 'Decommission legacy on-prem CRM tables after client sign-off.',
      ownerId: elena.id,
      isArchived: true,
      archivedAt: daysFromNow(-14),
      memberIds: [elena.id, alex.id, david.id],
    },
  ];

  const projects = {};
  for (const p of projectsSpec) {
    const created = await prisma.project.create({
      data: {
        key: p.key,
        name: p.name,
        description: p.description,
        ownerId: p.ownerId,
        isArchived: p.isArchived,
        archivedAt: p.archivedAt || null,
        members: {
          create: p.memberIds.map((userId) => ({ userId })),
        },
      },
    });
    projects[p.key] = created;
  }

  const tasksSpec = [
    // ACME (8 tasks)
    {
      ref: 'ACME-1',
      projectKey: 'ACME',
      num: 1,
      title: 'Finalize OAuth2 & SAML SSO specification',
      description: 'Document IdP metadata exchange, callback URLs, and role claim mapping with Acme IT.',
      priority: 'HIGH',
      status: 'DONE',
      dueDate: daysFromNow(-38),
      completedAt: daysFromNow(-40),
      assignees: [alex, david].filter(Boolean).filter((u) => [elena.id, alex.id, priya.id, marcus.id, sofia.id].includes(u.id)),
      comments: [
        { author: alex, body: 'Acme IT approved the SAML assertion attribute mapping.' },
      ],
    },
    {
      ref: 'ACME-2',
      projectKey: 'ACME',
      num: 2,
      title: 'Implement SSO callback endpoint and session exchange',
      description: 'Validate signed assertions, provision user session tokens, and handle clock skew.',
      priority: 'HIGH',
      status: 'IN_REVIEW',
      dueDate: daysFromNow(-2), // OVERDUE
      assignees: [alex, sofia],
      blockedBy: ['ACME-1'],
      comments: [
        { author: alex, body: 'PR #142 is ready for QA verification on staging.' },
        { author: sofia, body: 'Running edge-case tests for expired SAML assertions today.' },
      ],
    },
    {
      ref: 'ACME-3',
      projectKey: 'ACME',
      num: 3,
      title: 'Design invoice history & PDF receipt drawer',
      description: 'Create responsive Figma specs with status pills, download state, and empty states.',
      priority: 'MEDIUM',
      status: 'DONE',
      dueDate: daysFromNow(-22),
      completedAt: daysFromNow(-24),
      assignees: [marcus],
    },
    {
      ref: 'ACME-4',
      projectKey: 'ACME',
      num: 4,
      title: 'Build client invoice table with server pagination',
      description: 'Connect frontend table to /api/invoices with date range filters and CSV export.',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      dueDate: daysFromNow(3), // Due this week
      assignees: [priya, alex],
      blockedBy: ['ACME-3'],
    },
    {
      ref: 'ACME-5',
      projectKey: 'ACME',
      num: 5,
      title: 'Add accessibility keyboard navigation to portal sidebar',
      description: 'Ensure full WCAG 2.1 AA focus rings, skip links, and aria-current states.',
      priority: 'LOW',
      status: 'BACKLOG',
      dueDate: daysFromNow(12),
      assignees: [priya],
    },
    {
      ref: 'ACME-6',
      projectKey: 'ACME',
      num: 6,
      title: 'Security penetration test remediation checklist',
      description: 'Address CSP header findings and rate-limiting thresholds before launch.',
      priority: 'HIGH',
      status: 'BLOCKED',
      previousStatus: 'IN_PROGRESS',
      dueDate: daysFromNow(-4), // OVERDUE
      assignees: [alex, sofia],
      comments: [
        { author: sofia, body: 'Blocked awaiting updated WAF rules from client security team.' },
      ],
    },
    {
      ref: 'ACME-7',
      projectKey: 'ACME',
      num: 7,
      title: 'Portal UAT sign-off & launch readiness',
      description: 'Execute final end-to-end smoke suite with client stakeholders.',
      priority: 'HIGH',
      status: 'BACKLOG',
      dueDate: daysFromNow(10),
      assignees: [sofia, marcus],
      blockedBy: ['ACME-2', 'ACME-4'],
    },
    {
      ref: 'ACME-8',
      projectKey: 'ACME',
      num: 8,
      title: 'Set up staging seed fixtures for Acme demo',
      description: 'Populate anonymized test invoices and support tickets in staging.',
      priority: 'LOW',
      status: 'DONE',
      dueDate: daysFromNow(-12),
      completedAt: daysFromNow(-13),
      assignees: [sofia],
    },

    // FINX (7 tasks)
    {
      ref: 'FINX-1',
      projectKey: 'FINX',
      num: 1,
      title: 'Design immutable ledger journal schema',
      description: 'Model debit/credit postings with idempotency keys and currency precision.',
      priority: 'HIGH',
      status: 'DONE',
      dueDate: daysFromNow(-45),
      completedAt: daysFromNow(-46),
      assignees: [alex],
    },
    {
      ref: 'FINX-2',
      projectKey: 'FINX',
      num: 2,
      title: 'Implement idempotent payout webhook handler',
      description: 'Verify HMAC signatures and deduplicate retried Stripe/ACH events.',
      priority: 'HIGH',
      status: 'DONE',
      dueDate: daysFromNow(-5),
      completedAt: daysFromNow(-3), // Completed this week!
      assignees: [alex, david],
      blockedBy: ['FINX-1'],
    },
    {
      ref: 'FINX-3',
      projectKey: 'FINX',
      num: 3,
      title: 'Provision dead-letter queue & retry alerts',
      description: 'Configure exponential backoff and PagerDuty alerts for failed ledger syncs.',
      priority: 'MEDIUM',
      status: 'IN_PROGRESS',
      dueDate: daysFromNow(-1), // OVERDUE
      assignees: [david],
      comments: [
        { author: david, body: 'Terraform module applied in dev; validating alert thresholds.' },
      ],
    },
    {
      ref: 'FINX-4',
      projectKey: 'FINX',
      num: 4,
      title: 'Automated nightly balance reconciliation job',
      description: 'Compare internal ledger totals against bank settlement files and flag discrepancies.',
      priority: 'HIGH',
      status: 'IN_REVIEW',
      dueDate: daysFromNow(2), // Due this week
      assignees: [alex, sofia],
      blockedBy: ['FINX-2', 'FINX-3'],
    },
    {
      ref: 'FINX-5',
      projectKey: 'FINX',
      num: 5,
      title: 'Load test ledger API at 500 req/sec',
      description: 'Benchmark connection pool saturation and p99 transaction latency.',
      priority: 'MEDIUM',
      status: 'BLOCKED',
      previousStatus: 'IN_REVIEW',
      dueDate: daysFromNow(5),
      assignees: [david, sofia],
    },
    {
      ref: 'FINX-6',
      projectKey: 'FINX',
      num: 6,
      title: 'Write OpenAPI 3.1 contract documentation',
      description: 'Document webhook payloads, error codes, and idempotency headers.',
      priority: 'LOW',
      status: 'DONE',
      dueDate: daysFromNow(-18),
      completedAt: daysFromNow(-17),
      assignees: [alex],
    },
    {
      ref: 'FINX-7',
      projectKey: 'FINX',
      num: 7,
      title: 'Add SOC2 audit log retention policy',
      description: 'Configure 7-year encrypted archive bucket with lifecycle lock.',
      priority: 'MEDIUM',
      status: 'BACKLOG',
      dueDate: daysFromNow(18),
      assignees: [david],
    },

    // NOVA (7 tasks)
    {
      ref: 'NOVA-1',
      projectKey: 'NOVA',
      num: 1,
      title: 'Audit onboarding funnel drop-off cohorts',
      description: 'Analyze step-by-step conversion across iOS and Android sign-up flows.',
      priority: 'HIGH',
      status: 'DONE',
      dueDate: daysFromNow(-30),
      completedAt: daysFromNow(-32),
      assignees: [hannah],
    },
    {
      ref: 'NOVA-2',
      projectKey: 'NOVA',
      num: 2,
      title: 'Prototype 3-step progressive KYC screens',
      description: 'Reduce form fields on screen 1 and add inline document capture guidance.',
      priority: 'HIGH',
      status: 'DONE',
      dueDate: daysFromNow(-10),
      completedAt: daysFromNow(-9),
      assignees: [marcus, priya],
      blockedBy: ['NOVA-1'],
    },
    {
      ref: 'NOVA-3',
      projectKey: 'NOVA',
      num: 3,
      title: 'Implement biometric passkey enrollment UI',
      description: 'Add FaceID/TouchID prompt after initial email verification.',
      priority: 'MEDIUM',
      status: 'IN_PROGRESS',
      dueDate: daysFromNow(4), // Due this week
      assignees: [priya],
    },
    {
      ref: 'NOVA-4',
      projectKey: 'NOVA',
      num: 4,
      title: 'Track funnel step events in telemetry SDK',
      description: 'Emit structured screen timing and validation error events.',
      priority: 'MEDIUM',
      status: 'IN_REVIEW',
      dueDate: daysFromNow(-3), // OVERDUE
      assignees: [hannah, priya],
      comments: [
        { author: hannah, body: 'Events verified in dev warehouse; checking iOS payload casing.' },
      ],
    },
    {
      ref: 'NOVA-5',
      projectKey: 'NOVA',
      num: 5,
      title: 'Localize onboarding copy for ES & FR markets',
      description: 'Externalize strings and test RTL/long-text layout wrapping.',
      priority: 'LOW',
      status: 'BACKLOG',
      dueDate: daysFromNow(15),
      assignees: [marcus],
    },
    {
      ref: 'NOVA-6',
      projectKey: 'NOVA',
      num: 6,
      title: 'A/B test instant verification badge',
      description: 'Configure 50/50 experiment split and primary activation metric.',
      priority: 'MEDIUM',
      status: 'DONE',
      dueDate: daysFromNow(-4),
      completedAt: daysFromNow(-2), // Completed this week!
      assignees: [hannah, marcus],
    },
    {
      ref: 'NOVA-7',
      projectKey: 'NOVA',
      num: 7,
      title: 'Polish empty-state illustrations for wallet screen',
      description: 'Export crisp SVG assets under 15KB each.',
      priority: 'LOW',
      status: 'DONE',
      dueDate: daysFromNow(-27),
      completedAt: daysFromNow(-28),
      assignees: [marcus],
    },

    // DATA (6 tasks)
    {
      ref: 'DATA-1',
      projectKey: 'DATA',
      num: 1,
      title: 'Define dimensional schema for weekly revenue marts',
      description: 'Align fiscal calendar grain and customer segmentation dimensions.',
      priority: 'HIGH',
      status: 'DONE',
      dueDate: daysFromNow(-34),
      completedAt: daysFromNow(-35),
      assignees: [hannah, alex],
    },
    {
      ref: 'DATA-2',
      projectKey: 'DATA',
      num: 2,
      title: 'Migrate ETL ingestion workers to incremental checkpoints',
      description: 'Replace full-table nightly snapshots with watermark-based CDC.',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      dueDate: daysFromNow(-5), // OVERDUE
      assignees: [david, alex],
      blockedBy: ['DATA-1'],
    },
    {
      ref: 'DATA-3',
      projectKey: 'DATA',
      num: 3,
      title: 'Add automated dbt freshness & null-rate tests',
      description: 'Fail pipeline runs if critical foreign keys or amounts are null.',
      priority: 'MEDIUM',
      status: 'IN_PROGRESS',
      dueDate: daysFromNow(1), // Due tomorrow
      assignees: [hannah],
    },
    {
      ref: 'DATA-4',
      projectKey: 'DATA',
      num: 4,
      title: 'Optimize slow retention cohort query',
      description: 'Add composite covering index and pre-aggregate weekly active counts.',
      priority: 'HIGH',
      status: 'DONE',
      dueDate: daysFromNow(-6),
      completedAt: daysFromNow(-5), // Completed this week!
      assignees: [alex, hannah],
    },
    {
      ref: 'DATA-5',
      projectKey: 'DATA',
      num: 5,
      title: 'Configure warehouse cost anomaly budget alerts',
      description: 'Notify #infra-ops if daily compute credits exceed baseline by 35%.',
      priority: 'LOW',
      status: 'BACKLOG',
      dueDate: null,
      assignees: [david],
    },
    {
      ref: 'DATA-6',
      projectKey: 'DATA',
      num: 6,
      title: 'Backfill Q3 historical event partitions',
      description: 'Reprocess archived S3 parquet logs after schema patch.',
      priority: 'MEDIUM',
      status: 'DONE',
      dueDate: daysFromNow(-16),
      completedAt: daysFromNow(-15),
      assignees: [david, hannah],
    },

    // LEG (Archived project - 2 tasks)
    {
      ref: 'LEG-1',
      projectKey: 'LEG',
      num: 1,
      title: 'Export legacy customer notes to cold archive',
      description: 'Verify SHA-256 checksums on exported JSONL archives.',
      priority: 'MEDIUM',
      status: 'DONE',
      dueDate: daysFromNow(-50),
      completedAt: daysFromNow(-51),
      assignees: [alex, david],
    },
    {
      ref: 'LEG-2',
      projectKey: 'LEG',
      num: 2,
      title: 'Shut down legacy CRM read replicas',
      description: 'Confirm zero active connections for 7 days before termination.',
      priority: 'LOW',
      status: 'DONE',
      dueDate: daysFromNow(-42),
      completedAt: daysFromNow(-42),
      assignees: [david],
    },
  ];

  const createdTasksByRef = {};

  for (const t of tasksSpec) {
    const project = projects[t.projectKey];
    const created = await prisma.task.create({
      data: {
        projectId: project.id,
        taskNumber: t.num,
        title: t.title,
        description: t.description,
        priority: t.priority,
        status: t.status,
        previousStatus: t.previousStatus || null,
        dueDate: t.dueDate,
        dueDateVersion: 1,
        completedAt: t.completedAt || null,
        createdById: elena.id,
        assignees: {
          create: t.assignees.map((u) => ({ userId: u.id })),
        },
      },
    });
    createdTasksByRef[t.ref] = created;

    // Seed realistic immutable history timeline
    await prisma.taskHistory.create({
      data: {
        taskId: created.id,
        actorId: elena.id,
        action: 'CREATED',
        field: 'status',
        newValue: 'BACKLOG',
        createdAt: daysFromNow(-50),
      },
    });

    for (const u of t.assignees) {
      await prisma.taskHistory.create({
        data: {
          taskId: created.id,
          actorId: elena.id,
          action: 'ASSIGNED',
          field: 'assignees',
          newValue: u.name,
          createdAt: daysFromNow(-49),
        },
      });
    }

    if (t.status !== 'BACKLOG') {
      await prisma.taskHistory.create({
        data: {
          taskId: created.id,
          actorId: t.assignees[0]?.id || elena.id,
          action: 'STATUS_CHANGED',
          field: 'status',
          oldValue: 'BACKLOG',
          newValue: t.status === 'BLOCKED' ? t.previousStatus : 'IN_PROGRESS',
          createdAt: daysFromNow(-12),
        },
      });
      if (t.status !== 'IN_PROGRESS') {
        await prisma.taskHistory.create({
          data: {
            taskId: created.id,
            actorId: t.assignees[0]?.id || elena.id,
            action: 'STATUS_CHANGED',
            field: 'status',
            oldValue: t.status === 'BLOCKED' ? t.previousStatus : 'IN_PROGRESS',
            newValue: t.status,
            createdAt: t.completedAt || daysFromNow(-4),
          },
        });
      }
    }

    if (t.comments) {
      for (const c of t.comments) {
        await prisma.comment.create({
          data: {
            taskId: created.id,
            authorId: c.author.id,
            body: c.body,
            createdAt: daysFromNow(-1),
          },
        });
        await prisma.taskHistory.create({
          data: {
            taskId: created.id,
            actorId: c.author.id,
            action: 'COMMENTED',
            field: 'comment',
            newValue: c.body,
            createdAt: daysFromNow(-1),
          },
        });
      }
    }
  }

  // Create dependencies
  for (const t of tasksSpec) {
    if (!t.blockedBy) continue;
    const task = createdTasksByRef[t.ref];
    for (const blockerRef of t.blockedBy) {
      const blockingTask = createdTasksByRef[blockerRef];
      await prisma.taskDependency.create({
        data: {
          taskId: task.id,
          blockingTaskId: blockingTask.id,
        },
      });
      await prisma.taskHistory.create({
        data: {
          taskId: task.id,
          actorId: elena.id,
          action: 'DEPENDENCY_ADDED',
          field: 'dependencies',
          newValue: `${blockerRef} (${blockingTask.title})`,
          createdAt: daysFromNow(-15),
        },
      });
    }
  }

  // Leave overdue alerts active by default so Mayank sees his overdue alerts immediately,
  // and dismiss FINX-3 for Rohan so both active and dismissed states are visible.
  const finx3 = createdTasksByRef['FINX-3'];
  await prisma.alertDismissal.create({
    data: {
      taskId: finx3.id,
      userId: david.id,
      dueDateVersion: finx3.dueDateVersion,
      dismissedDueDate: finx3.dueDate,
    },
  });

  console.log('Seed completed:');
  console.log('- 1 Manager (Krishna Chauhan): manager@taskflow.dev / Manager123!');
  console.log('- 6 Members: mayank@taskflow.dev (Mayank Singh), dev@taskflow.dev (Dev Tomar), sahil@taskflow.dev (Sahil Singh), sunny@taskflow.dev (Sunny Chaudhary), rohan@taskflow.dev, ananya@taskflow.dev / Member123!');
  console.log('- 5 Projects (4 active, 1 archived)');
  console.log(`- ${tasksSpec.length} Tasks with dependencies, history, comments, and overdue alerts`);
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
