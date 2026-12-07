const bcrypt = require('bcrypt');
const request = require('supertest');
const prisma = require('../src/config/prisma');
const app = require('../src/app');

async function resetDb() {
  await prisma.alertDismissal.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.taskHistory.deleteMany();
  await prisma.taskDependency.deleteMany();
  await prisma.taskAssignee.deleteMany();
  await prisma.task.deleteMany();
  await prisma.projectMember.deleteMany();
  await prisma.project.deleteMany();
  await prisma.user.deleteMany();
}

async function createUser({ name, email, password = 'Password123!', role = 'MEMBER', jobTitle = 'Staff' }) {
  const passwordHash = await bcrypt.hash(password, 10);
  return prisma.user.create({
    data: { name, email, passwordHash, role, jobTitle },
  });
}

async function loginAs(email, password = 'Password123!') {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res.body.token;
}

module.exports = {
  app,
  prisma,
  resetDb,
  createUser,
  loginAs,
};
