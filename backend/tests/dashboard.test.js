const request = require('supertest');
const { app, resetDb, createUser, loginAs } = require('./helpers');

describe('Dashboard Analytics', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('computes portfolio KPIs for MANAGER and project-scoped KPIs for MEMBER', async () => {
    await createUser({ name: 'Manager', email: 'm@test.dev', role: 'MANAGER' });
    const dev1 = await createUser({ name: 'Dev1', email: 'd1@test.dev', role: 'MEMBER' });
    const dev2 = await createUser({ name: 'Dev2', email: 'd2@test.dev', role: 'MEMBER' });

    const mToken = await loginAs('m@test.dev');
    const d1Token = await loginAs('d1@test.dev');

    const p1 = (
      await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${mToken}`)
        .send({ key: 'P1', name: 'Project One', memberIds: [dev1.id] })
    ).body.project;

    const p2 = (
      await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${mToken}`)
        .send({ key: 'P2', name: 'Project Two', memberIds: [dev2.id] })
    ).body.project;

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const inTwoDays = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();

    // P1 task (overdue, assigned to dev1)
    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${mToken}`)
      .send({ projectId: p1.id, title: 'P1 Overdue', dueDate: yesterday, assigneeIds: [dev1.id] });

    // P2 task (due this week, assigned to dev2)
    const t2 = (
      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${mToken}`)
        .send({ projectId: p2.id, title: 'P2 Completed', dueDate: inTwoDays, assigneeIds: [dev2.id] })
    ).body.task;

    for (const s of ['IN_PROGRESS', 'IN_REVIEW', 'DONE']) {
      await request(app)
        .patch(`/api/tasks/${t2.id}/status`)
        .set('Authorization', `Bearer ${mToken}`)
        .send({ status: s });
    }

    const mgrDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${mToken}`);
    expect(mgrDash.status).toBe(200);
    expect(mgrDash.body.scope).toBe('PORTFOLIO');
    expect(mgrDash.body.kpis.openTasks).toBe(1);
    expect(mgrDash.body.kpis.overdueTasks).toBe(1);
    expect(mgrDash.body.kpis.completedThisWeek).toBe(1);
    expect(mgrDash.body.completionTrend).toHaveLength(8);
    expect(mgrDash.body.projectOverview).toHaveLength(2);

    // Dev1 only belongs to P1, so should only see P1 metrics
    const devDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${d1Token}`);
    expect(devDash.status).toBe(200);
    expect(devDash.body.scope).toBe('MEMBER');
    expect(devDash.body.kpis.openTasks).toBe(1);
    expect(devDash.body.kpis.completedThisWeek).toBe(0);
    expect(devDash.body.projectOverview).toHaveLength(1);
    expect(devDash.body.projectOverview[0].key).toBe('P1');
  });
});
