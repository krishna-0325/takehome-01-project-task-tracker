const { PrismaClient } = require('@prisma/client');

const globalForPrisma = globalThis;

function buildDatabaseUrl() {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  let url = String(raw).trim().replace(/^["']|["']$/g, '');
  // Ensure Supabase transaction pooler (port 6543) always disables prepared statements for Prisma
  if (url.includes(':6543/') && !url.includes('pgbouncer=true')) {
    url += url.includes('?') ? '&pgbouncer=true' : '?pgbouncer=true';
  }
  return url;
}

const resolvedUrl = buildDatabaseUrl();

const prisma =
  globalForPrisma.__prismaClient ||
  new PrismaClient({
    ...(resolvedUrl ? { datasources: { db: { url: resolvedUrl } } } : {}),
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__prismaClient = prisma;
}

module.exports = prisma;
