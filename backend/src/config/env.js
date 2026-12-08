require('dotenv').config();

function cleanEnv(val, fallback = '') {
  if (val == null) return fallback;
  const trimmed = String(val).trim().replace(/^["']|["']$/g, '');
  return trimmed || fallback;
}

const env = {
  port: Number(cleanEnv(process.env.PORT, '5000')) || 5000,
  nodeEnv: cleanEnv(process.env.NODE_ENV, 'development'),
  databaseUrl: cleanEnv(process.env.DATABASE_URL, ''),
  jwtSecret: cleanEnv(process.env.JWT_SECRET, 'dev-fallback-secret-do-not-use-in-prod'),
  jwtExpiresIn: cleanEnv(process.env.JWT_EXPIRES_IN, '7d'),
  corsOrigin: cleanEnv(process.env.CORS_ORIGIN, 'http://localhost:5173'),
};

module.exports = env;
