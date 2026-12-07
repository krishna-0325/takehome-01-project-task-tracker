const request = require('supertest');
const { app, resetDb, createUser, loginAs } = require('./helpers');

describe('Task Lifecycle and Dependencies', () => {
  let managerToken;
  let memberToken;
  let projectId;
  let member;

  beforeEach(async () => {
    await resetDb();
    await createUser({
      name: 'Manager',
      email: 'manager@test.dev',
      role: 'MANAGER',
    });
    member = await createUser({
      name: 'Dev Member',
      email: 'dev@test.dev',
      role: 'MEMBER',
    });
    managerToken = await loginAs('manager@test.dev');
    memberToken = await loginAs('dev@test.dev');

    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ key: 'FLOW', name: 'Workflow Project', memberIds: [member.id] });
    projectId = projRes.body.project.id;
  });

  async function createTask(title) {
    const res = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ projectId, title, assigneeIds: [member.id] });
    return res.body.task;
  }

  it('enforces legal lifecycle transitions and rejects invalid jumps with 400 leaving status unchanged', async () => {
    const task = await createTask('Lifecycle Task');
    expect(task.status).toBe('BACKLOG');

    // Invalid jump: BACKLOG -> DONE
    const invalidRes = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'DONE' });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.error).toMatch(/BACKLOG to DONE/i);

    // Verify status remained BACKLOG
    const check1 = await request(app)
      .get(`/api/tasks/${task.id}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(check1.body.task.status).toBe('BACKLOG');

    // Valid progression: BACKLOG -> IN_PROGRESS -> IN_REVIEW -> DONE -> IN_REVIEW (reopen)
    const r1 = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_PROGRESS' });
    expect(r1.status).toBe(200);
    expect(r1.body.task.status).toBe('IN_PROGRESS');

    const r2 = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_REVIEW' });
    expect(r2.status).toBe(200);
    expect(r2.body.task.status).toBe('IN_REVIEW');

    const r3 = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'DONE' });
    expect(r3.status).toBe(200);
    expect(r3.body.task.status).toBe('DONE');
    expect(r3.body.task.completedAt).toBeTruthy();

    // Reopen DONE -> IN_REVIEW
    const r4 = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_REVIEW' });
    expect(r4.status).toBe(200);
    expect(r4.body.task.status).toBe('IN_REVIEW');
    expect(r4.body.task.completedAt).toBeNull();
  });

  it('stores previousStatus on BLOCKED and restores exact previous status on unblock', async () => {
    const task = await createTask('Blockable Task');

    // Cannot block from BACKLOG
    const badBlock = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'BLOCKED' });
    expect(badBlock.status).toBe(400);

    // Move to IN_PROGRESS -> BLOCKED -> must restore only to IN_PROGRESS
    await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_PROGRESS' });

    const blocked1 = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'BLOCKED' });
    expect(blocked1.status).toBe(200);
    expect(blocked1.body.task.previousStatus).toBe('IN_PROGRESS');

    // Trying to unblock to IN_REVIEW when blocked from IN_PROGRESS must fail
    const wrongUnblock = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_REVIEW' });
    expect(wrongUnblock.status).toBe(400);

    const unblock1 = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_PROGRESS' });
    expect(unblock1.status).toBe(200);
    expect(unblock1.body.task.status).toBe('IN_PROGRESS');
    expect(unblock1.body.task.previousStatus).toBeNull();

    // Move to IN_REVIEW -> BLOCKED -> must restore to IN_REVIEW
    await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_REVIEW' });

    const blocked2 = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'BLOCKED' });
    expect(blocked2.body.task.previousStatus).toBe('IN_REVIEW');

    const unblock2 = await request(app)
      .patch(`/api/tasks/${task.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_REVIEW' });
    expect(unblock2.status).toBe(200);
    expect(unblock2.body.task.status).toBe('IN_REVIEW');
  });

  it('prevents DONE when blocking task is incomplete and blocks circular/self dependencies', async () => {
    const taskA = await createTask('Task A');
    const taskB = await createTask('Task B');
    const taskC = await createTask('Task C');

    // Self-dependency rejected
    const selfDep = await request(app)
      .post(`/api/tasks/${taskA.id}/dependencies`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ blockingTaskId: taskA.id });
    expect(selfDep.status).toBe(400);

    // B blocked by A, C blocked by B
    const dep1 = await request(app)
      .post(`/api/tasks/${taskB.id}/dependencies`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ blockingTaskId: taskA.id });
    expect(dep1.status).toBe(201);

    const dep2 = await request(app)
      .post(`/api/tasks/${taskC.id}/dependencies`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ blockingTaskId: taskB.id });
    expect(dep2.status).toBe(201);

    // Circular chain: A blocked by C -> rejected!
    const cycleDep = await request(app)
      .post(`/api/tasks/${taskA.id}/dependencies`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ blockingTaskId: taskC.id });
    expect(cycleDep.status).toBe(400);
    expect(cycleDep.body.error).toMatch(/circular/i);

    // Move B to IN_REVIEW and try to mark DONE while A is BACKLOG -> rejected
    await request(app)
      .patch(`/api/tasks/${taskB.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_PROGRESS' });
    await request(app)
      .patch(`/api/tasks/${taskB.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_REVIEW' });

    const blockedDone = await request(app)
      .patch(`/api/tasks/${taskB.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'DONE' });
    expect(blockedDone.status).toBe(400);
    expect(blockedDone.body.error).toMatch(/blocking task/i);

    // Finish A -> now B can move to DONE
    for (const st of ['IN_PROGRESS', 'IN_REVIEW', 'DONE']) {
      await request(app)
        .patch(`/api/tasks/${taskA.id}/status`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ status: st });
    }

    const allowedDone = await request(app)
      .patch(`/api/tasks/${taskB.id}/status`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'DONE' });
    expect(allowedDone.status).toBe(200);
    expect(allowedDone.body.task.status).toBe('DONE');
  });
});
