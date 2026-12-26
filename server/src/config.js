import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';

const env = process.env;
if (env.NODE_ENV === 'production' && (!env.JWT_SECRET || !env.MONGODB_URI)) {
  throw new Error('JWT_SECRET and MONGODB_URI are required in production');
}

// Local development: keep the secret on disk so a server restart does not log everyone out.
function localSecret() {
  const dir = new URL('../.data/', import.meta.url);
  const file = new URL('../.jwt-secret', import.meta.url);
  try { return fs.readFileSync(file, 'utf8'); } catch { /* first run */ }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, secret);
  return secret;
}

export const config = {
  port: Number(env.PORT) || 4000,
  mongoUri: env.MONGODB_URI || '',
  jwtSecret: env.JWT_SECRET || localSecret(),
  geminiKey: env.GEMINI_API_KEY || '',
  geminiModel: env.GEMINI_MODEL || '',
  adminEmail: (env.ADMIN_EMAIL || '').toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || '',
  clientOrigin: env.CLIENT_ORIGIN || 'http://localhost:5173',
  // Never slower than one ball every 3 seconds
  // Oldest balls are removed beyond this, so a free database does not fill up
  keepBalls: Math.max(1000, Number(env.KEEP_BALLS) || 250_000),
  ballIntervalMs: Math.min(Number(env.BALL_INTERVAL_MS) || 2500, 2900),
};
