// Cross-platform task runner (env-var prefixes like `FOO=bar cmd` don't work in Windows shells).
//
//   node scripts/run.mjs <env> <task>
//     env   mock | testnet | mainnet    → apps/api/.env | .env.testnet | .env.mainnet
//     task  db | api | signer | worker | check | check-send | admin <email> [ROLE]
//
// The API's env file is the single source of truth: `db` reads DATABASE_URL from it, so migrations
// can never run against a different database than the API will use.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [envName = 'mock', task = '', ...rest] = process.argv.slice(2);
const envFile = envName === 'mock' ? '.env' : `.env.${envName}`;
const envPath = resolve(root, 'apps/api', envFile);
if (!existsSync(envPath)) {
  console.error(`Missing apps/api/${envFile} — copy apps/api/.env.example and fill it in (see QUICKSTART.md).`);
  process.exit(1);
}
const fromFile = Object.fromEntries(
  readFileSync(envPath, 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i), l.slice(i + 1).trim().replace(/^"(.*)"$/, '$1')];
  }),
);
const env = { ...process.env, ENV_FILE: envFile, DATABASE_URL: fromFile.DATABASE_URL };

const pnpm = (...args) => {
  const r = spawnSync('corepack', ['pnpm', ...args], { cwd: root, env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status) process.exit(r.status);
};

switch (task) {
  case 'db':
    pnpm('--filter', '@halley/db', 'exec', 'prisma', 'migrate', 'deploy');
    pnpm('--filter', '@halley/db', 'exec', 'tsx', 'prisma/seed.ts');
    break;
  case 'api': pnpm('--filter', '@halley/api', 'dev'); break;
  case 'signer': {
    // The signer keeps one env file per network next to its keys: .env (testnet) and .env.mainnet.
    env.ENV_FILE = envName === 'mainnet' ? '.env.mainnet' : '.env';
    pnpm('--filter', '@halley/signer', 'start');
    break;
  }
  case 'worker': pnpm('--filter', '@halley/api', 'build'); pnpm('--filter', '@halley/api', 'start:worker'); break;
  case 'check': pnpm('--filter', '@halley/api', 'chain:check'); break;
  case 'check-send': pnpm('--filter', '@halley/api', 'chain:check', '--', '--send'); break;
  case 'admin': pnpm('--filter', '@halley/api', 'build'); pnpm('--filter', '@halley/api', 'admin:create', ...rest); break;
  default:
    console.error('Usage: node scripts/run.mjs <mock|testnet|mainnet> <db|api|signer|worker|check|check-send|admin <email> [ROLE]>');
    process.exit(1);
}
