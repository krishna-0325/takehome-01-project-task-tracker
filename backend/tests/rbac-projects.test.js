const request = require('supertest');
const { app, prisma, resetDb, createUser, loginAs } = require('./helpers');

describe('Authorization, Projects, and Assignments', () => {
  let manager;
  let memberA;
  let memberB;
  let managerToken;
  let memberAToken;
  let memberBToken;

  beforeEach(async () => {
    await resetDb();
    manager = await createUser({
      name: 'Manager One',
      email: 'manager@test.dev',
      role: 'MANAGER',
    });
    memberA = await createUser({
      name: 'Member Alpha',
      email: 'alpha@test.dev',
      role: 'MEMBER',
    });
    memberB = await createUser({
      name: 'Member Beta',
      email: 'beta@test.dev',
      role: 'MEMBER',
    });

    managerToken = await loginAs('manager@test.dev');
    memberAToken = await loginAs('alpha@test.dev');
    memberBToken = await loginAs('beta@test.dev');
  });

  it('forbids MEMBER from creating, archiving projects, or deleting tasks', async () => {
    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({ key: 'NOPE', name: 'Unauthorized Project' });
    expect(projRes.status).toBe(403);

    const createdProj = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ key: 'ACME', name: 'Acme Portal', memberIds: [memberA.id] });
    expect(createdProj.status).toBe(201);
    const projectId = createdProj.body.project.id;

    const archiveRes = await request(app)
      .post(`/api/projects/${projectId}/archive`)
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(archiveRes.status).toBe(403);

    const taskRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ projectId, title: 'Manager Task', assigneeIds: [memberA.id] });
    expect(taskRes.status).toBe(201);

    const delTaskRes = await request(app)
      .delete(`/api/tasks/${taskRes.body.task.id}`)
      .set('Authorization', `Bearer ${memberAToken}`);
    expect(delTaskRes.status).toBe(403);
  });

  it('prevents MEMBER from accessing another project or its tasks', async () => {
    const createdProj = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ key: 'SEC', name: 'Secret Project', memberIds: [memberA.id] });
    const projectId = createdProj.body.project.id;

    const createdTask = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ projectId, title: 'Private Task', assigneeIds: [memberA.id] });
    const taskId = createdTask.body.task.id;

    // Member B is not on project SEC
    const projBRes = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${memberBToken}`);
    expect(projBRes.status).toBe(403);

    const taskBRes = await request(app)
      .get(`/api/tasks/${taskId}`)
      .set('Authorization', `Bearer ${memberBToken}`);
    expect(taskBRes.status).toBe(403);

    const listBRes = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${memberBToken}`);
    expect(listBRes.status).toBe(200);
    expect(listBRes.body.projects).toHaveLength(0);
  });

  it('rejects assigning non-project members and auto-unassigns on member removal with history', async () => {
    const createdProj = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ key: 'WEB', name: 'Web App', memberIds: [memberA.id] });
    const projectId = createdProj.body.project.id;

    // Attempt to assign memberB who is NOT a member of WEB
    const badAssignRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        projectId,
        title: 'Task with outsider',
        assigneeIds: [memberA.id, memberB.id],
      });
    expect(badAssignRes.status).toBe(400);
    expect(badAssignRes.body.error).toMatch(/members of this project/i);

    // Create task with memberA assigned
    const taskRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        projectId,
        title: 'Assigned to Alpha',
        assigneeIds: [memberA.id],
      });
    expect(taskRes.status).toBe(201);
    const taskId = taskRes.body.task.id;
    expect(taskRes.body.task.assignees).toHaveLength(1);

    // Remove memberA from project
    const removeRes = await request(app)
      .delete(`/api/projects/${projectId}/members/${memberA.id}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(removeRes.status).toBe(200);
    expect(removeRes.body.unassignedTaskCount).toBe(1);

    // Verify task now has 0 assignees and recorded UNASSIGNED in history
    const updatedTask = await prisma.task.findUnique({
      where: { id: taskId },
      include: { assignees: true, history: true },
    });
    expect(updatedTask.assignees).toHaveLength(0);
    const unassignEntry = updatedTask.history.find(
      (h) => h.action === 'UNASSIGNED' && h.oldValue === 'Member Alpha'
    );
    expect(unassignEntry).toBeTruthy();
  });

  it('archives and restores projects softly without deleting tasks', async () => {
    const createdProj = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ key: 'ARC', name: 'Archivable', memberIds: [memberA.id] });
    const projectId = createdProj.body.project.id;

    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ projectId, title: 'Preserved Task' });

    const archiveRes = await request(app)
      .post(`/api/projects/${projectId}/archive`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.project.isArchived).toBe(true);

    // Hidden from default list
    const defaultList = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(defaultList.body.projects).toHaveLength(0);

    // Restore brings it back with its task intact
    const restoreRes = await request(app)
      .post(`/api/projects/${projectId}/restore`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.project.isArchived).toBe(false);
    expect(restoreRes.body.project.stats.totalTasks).toBe(1);
  });
});
