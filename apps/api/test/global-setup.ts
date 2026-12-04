import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import Redis from 'ioredis';
import './env';

/** Create/migrate/seed `halley_test` (migrate deploy creates the database if it is missing). */
export default async function setup() {
  const db = resolve(__dirname, '../../../packages/db');
  const env = { ...process.env };
  execSync('corepack pnpm exec prisma migrate deploy', { cwd: db, env, stdio: 'pipe' });
  execSync('corepack pnpm exec tsx prisma/seed.ts', { cwd: db, env, stdio: 'pipe' });
  const redis = new Redis(process.env.REDIS_URL!);
  await redis.flushdb(); // index 1 is reserved for tests
  await redis.quit();
}
