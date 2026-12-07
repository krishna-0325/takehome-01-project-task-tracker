const request = require('supertest');
const { app, resetDb, createUser, loginAs } = require('./helpers');

describe('Search, Bulk Actions, History Immutability, and Overdue Alerts', () => {
  let manager;
  let memberA;
  let memberB;
  let managerToken;
  let memberAToken;
  let memberBToken;
  let projectId;

  beforeEach(async () => {
    await resetDb();
    manager = await createUser({ name: 'Manager', email: 'mgr@test.dev', role: 'MANAGER' });
    memberA = await createUser({ name: 'Alice', email: 'alice@test.dev', role: 'MEMBER' });
    memberB = await createUser({ name: 'Bob', email: 'bob@test.dev', role: 'MEMBER' });

    managerToken = await loginAs('mgr@test.dev');
    memberAToken = await loginAs('alice@test.dev');
    memberBToken = await loginAs('bob@test.dev');

    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ key: 'OPS', name: 'Operations', memberIds: [memberA.id, memberB.id] });
    projectId = projRes.body.project.id;
  });

  it('supports server-side search, filters, sorting, pagination, and CSV export', async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        projectId,
        title: 'Billing reconciliation fix',
        description: 'Urgent ledger mismatch',
        priority: 'HIGH',
        dueDate: yesterday,
        assigneeIds: [memberA.id],
      });

    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        projectId,
        title: 'Update onboarding copy',
        description: 'Minor text polish',
        priority: 'LOW',
        dueDate: nextWeek,
        assigneeIds: [memberB.id],
      });

    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        projectId,
        title: 'Cache invalidation rule',
        description: 'Medium priority task',
        priority: 'MEDIUM',
        dueDate: null,
        assigneeIds: [memberA.id],
      });

    // Search + overdue filter
    const overdueSearch = await request(app)
      .get('/api/tasks?search=ledger&overdue=true')
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(overdueSearch.status).toBe(200);
    expect(overdueSearch.body.tasks).toHaveLength(1);
    expect(overdueSearch.body.tasks[0].title).toBe('Billing reconciliation fix');

    // Priority sort descending: HIGH, MEDIUM, LOW
    const sorted = await request(app)
      .get('/api/tasks?sortBy=priority&sortOrder=desc&limit=2&page=1')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(sorted.status).toBe(200);
    expect(sorted.body.pagination.total).toBe(3);
    expect(sorted.body.pagination.totalPages).toBe(2);
    expect(sorted.body.tasks.map((t) => t.priority)).toEqual(['HIGH', 'MEDIUM']);

    // CSV export reflects filter
    const csvRes = await request(app)
      .get(`/api/tasks/export?assigneeId=${memberB.id}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Update onboarding copy');
    expect(csvRes.text).not.toContain('Billing reconciliation fix');
  });

  it('handles bulk updates with partial success and per-task errors', async () => {
    const t1 = (
      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ projectId, title: 'Ready for review', assigneeIds: [memberA.id] })
    ).body.task;

    // Move t1 to IN_PROGRESS so IN_REVIEW is legal
    await request(app)
      .patch(`/api/tasks/${t1.id}/status`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ status: 'IN_PROGRESS' });

    const t2 = (
      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ projectId, title: 'Still in backlog', assigneeIds: [memberA.id] })
    ).body.task;

    // Bulk move both to IN_REVIEW: t1 succeeds, t2 fails (BACKLOG -> IN_REVIEW is illegal)
    const bulkRes = await request(app)
      .post('/api/tasks/bulk')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({
        taskIds: [t1.id, t2.id],
        operation: 'STATUS',
        status: 'IN_REVIEW',
      });

    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.summary).toEqual({ total: 2, succeeded: 1, failed: 1 });
    const res1 = bulkRes.body.results.find((r) => r.taskId === t1.id);
    const res2 = bulkRes.body.results.find((r) => r.taskId === t2.id);
    expect(res1.success).toBe(true);
    expect(res1.task.status).toBe('IN_REVIEW');
    expect(res2.success).toBe(false);
    expect(res2.error).toMatch(/Invalid status transition/i);
  });

  it('generates immutable audit history and comments that even managers cannot alter or delete', async () => {
    const t = (
      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ projectId, title: 'Audited Task', priority: 'LOW' })
    ).body.task;

    await request(app)
      .patch(`/api/tasks/${t.id}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ priority: 'HIGH' });

    const commentRes = await request(app)
      .post(`/api/tasks/${t.id}/comments`)
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({ body: 'Investigating root cause now.' });
    expect(commentRes.status).toBe(201);
    const commentId = commentRes.body.comment.id;

    const histRes = await request(app)
      .get(`/api/tasks/${t.id}/history`)
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.history.some((h) => h.action === 'CREATED')).toBe(true);
    expect(
      histRes.body.history.some(
        (h) => h.action === 'FIELD_UPDATED' && h.field === 'priority' && h.oldValue === 'LOW' && h.newValue === 'HIGH'
      )
    ).toBe(true);
    expect(histRes.body.history.some((h) => h.action === 'COMMENTED')).toBe(true);

    // Even MANAGER cannot edit or delete history or comments
    const entryId = histRes.body.history[0].id;
    const delHist = await request(app)
      .delete(`/api/tasks/${t.id}/history/${entryId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(delHist.status).toBe(403);

    const editComment = await request(app)
      .patch(`/api/tasks/${t.id}/comments/${commentId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ body: 'Tampered comment' });
    expect(editComment.status).toBe(403);

    const delComment = await request(app)
      .delete(`/api/tasks/${t.id}/comments/${commentId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(delComment.status).toBe(403);
  });

  it('detects overdue tasks, allows assigned member dismissal, and reappears after due-date change', async () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const oneDayAgo = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString();

    const overdueTask = (
      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          projectId,
          title: 'Overdue Deliverable',
          dueDate: twoDaysAgo,
          assigneeIds: [memberA.id],
        })
    ).body.task;

    // Member A sees 1 active overdue alert
    const alerts1 = await request(app)
      .get('/api/alerts')
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(alerts1.status).toBe(200);
    expect(alerts1.body.activeCount).toBe(1);

    // Member B (not assigned) cannot dismiss Member A's alert
    const unauthDismiss = await request(app)
      .post(`/api/alerts/${overdueTask.id}/dismiss`)
      .set('Authorization', `Bearer ${memberBToken}`);
    expect(unauthDismiss.status).toBe(403);

    // Member A dismisses the alert
    const dismissRes = await request(app)
      .post(`/api/alerts/${overdueTask.id}/dismiss`)
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(dismissRes.status).toBe(200);

    const countAfterDismiss = await request(app)
      .get('/api/alerts/count')
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(countAfterDismiss.body.count).toBe(0);

    // Manager changes due date (still in past, e.g. rescheduled to yesterday and still overdue)
    const updateDueRes = await request(app)
      .patch(`/api/tasks/${overdueTask.id}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ dueDate: oneDayAgo });
    expect(updateDueRes.status).toBe(200);
    expect(updateDueRes.body.task.dueDateVersion).toBe(2);

    // Alert MUST reappear for Member A!
    const alertsAfterChange = await request(app)
      .get('/api/alerts')
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(alertsAfterChange.body.activeCount).toBe(1);
    expect(alertsAfterChange.body.alerts[0].isDismissed).toBe(false);
    expect(alertsAfterChange.body.alerts[0].wasPreviouslyDismissedForOldDate).toBe(true);
  });
});
