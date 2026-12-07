const request = require('supertest');
const { app, resetDb, createUser } = require('./helpers');

describe('Authentication', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('allows valid login and returns JWT token without passwordHash', async () => {
    await createUser({
      name: 'Elena Manager',
      email: 'elena@test.dev',
      password: 'Password123!',
      role: 'MANAGER',
    });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'elena@test.dev', password: 'Password123!' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('elena@test.dev');
    expect(res.body.user.role).toBe('MANAGER');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('rejects invalid password with 401', async () => {
    await createUser({
      name: 'Alex Member',
      email: 'alex@test.dev',
      password: 'Password123!',
      role: 'MEMBER',
    });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alex@test.dev', password: 'WrongPassword!' });

    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/invalid/i);
  });

  it('rejects unauthorized requests without token or with malformed token', async () => {
    const noTokenRes = await request(app).get('/api/projects');
    expect(noTokenRes.status).toBe(401);

    const badTokenRes = await request(app)
      .get('/api/projects')
      .set('Authorization', 'Bearer not-a-real-jwt');
    expect(badTokenRes.status).toBe(401);
  });

  it('registers new users as MEMBER regardless of supplied role', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'New Hire',
      email: 'newhire@test.dev',
      password: 'Password123!',
      role: 'MANAGER', // attempted privilege escalation
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('MEMBER');
  });
});
