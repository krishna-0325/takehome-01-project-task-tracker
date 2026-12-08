const path = require('path');
const { execSync } = require('child_process');
const { PrismaClient } = require('@prisma/client');

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  'postgresql://postgres:postgres@localhost:5432/task_tracker_test?schema=public';

module.exports = async function setup() {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = TEST_DB_URL;
  process.env.DIRECT_URL = TEST_DB_URL;
  process.env.JWT_SECRET = 'test-jwt-secret-key';

  const adminUrl = TEST_DB_URL.replace(/\/[^/?]+(\?|$)/, '/postgres$1');
  const adminClient = new PrismaClient({
    datasources: { db: { url: adminUrl } },
  });

  try {
    const existing = await adminClient.$queryRawUnsafe(
      `SELECT 1 FROM pg_database WHERE datname = 'task_tracker_test'`
    );
    if (!Array.isArray(existing) || existing.length === 0) {
      await adminClient.$executeRawUnsafe(`CREATE DATABASE task_tracker_test`);
    }
  } finally {
    await adminClient.$disconnect();
  }

  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: TEST_DB_URL },
    stdio: 'pipe',
  });
};
