const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const prisma = require('./config/prisma');
const env = require('./config/env');
const { errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const projectRoutes = require('./routes/projects');
const taskRoutes = require('./routes/tasks');
const dashboardRoutes = require('./routes/dashboard');
const alertRoutes = require('./routes/alerts');

const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: false,
  })
);
const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'https://takehome-01-project-task-tracker.vercel.app',
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const normalizedOrigin = origin.trim().replace(/\/+$/, '');
      const envAllowed = env.corsOrigin
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean);
      const allowed = Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...envAllowed]));
      if (allowed.includes(normalizedOrigin) || allowed.includes('*')) {
        return callback(null, true);
      }
      console.warn(`CORS blocked origin: ${origin} (allowed: ${allowed.join(', ')})`);
      return callback(null, false);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
if (env.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

app.get('/api/health', async (req, res) => {
  if (req.query.db === 'true') {
    try {
      await prisma.$queryRaw`SELECT 1`;
      const userCount = await prisma.user.count();
      const sampleUser = await prisma.user.findUnique({
        where: { email: 'manager@taskflow.dev' },
        select: { id: true, role: true },
      });
      return res.json({
        status: 'ok',
        db: 'connected',
        userCount,
        hasManager: Boolean(sampleUser),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(503).json({
        status: 'degraded',
        db: 'error',
        code: err.code || err.name || 'DB_ERROR',
        meta: err.meta || null,
        timestamp: new Date().toISOString(),
      });
    }
  }
  return res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/alerts', alertRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

app.use(errorHandler);

module.exports = app;
