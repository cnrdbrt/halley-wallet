// One-time setup for running Halley against real chains:
//
//     corepack pnpm testnet:setup        corepack pnpm mainnet:setup
//
// Creates this machine's OWN wallet keys, fresh secrets and the two config files. Nothing is
// printed except public hot-wallet addresses. Keys are per machine and per network: they are never
// part of the zip, and must never be copied between people.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const net = process.argv[2];
if (net !== 'testnet' && net !== 'mainnet') {
  console.error('Usage: node scripts/setup-network.mjs <testnet|mainnet>');
  process.exit(1);
}
const mainnet = net === 'mainnet';
const signerEnv = resolve(root, 'apps/signer', mainnet ? '.env.mainnet' : '.env');
const apiEnv = resolve(root, 'apps/api', `.env.${net}`);
const keyFile = mainnet ? './.secrets/mnemonic.mainnet.txt' : './.secrets/mnemonic.txt';
const signerPort = mainnet ? 4101 : 4100;
const rnd = () => randomBytes(32).toString('hex');

if (existsSync(signerEnv) || existsSync(apiEnv)) {
  console.error(`Already set up: ${existsSync(signerEnv) ? signerEnv : apiEnv} exists. Delete both env files first if you really want to start over\n(the key file is never overwritten — funds on its addresses stay with it).`);
  process.exit(1);
}

const token = rnd();
const caps = mainnet
  ? ['# Deliberately tiny. Raise them on purpose once deposits and withdrawals are proven on each chain.',
     'SIGNER_MAX_PER_TX={"USDT":"25","TRX":"100","SOL":"0.2","BNB":"0.03"}',
     'SIGNER_MAX_DAILY={"USDT":"100","TRX":"400","SOL":"1","BNB":"0.15"}']
  : [];
writeFileSync(signerEnv, [
  `MODE=${net}`, `SIGNER_PORT=${signerPort}`, 'SIGNER_HOST=127.0.0.1', `SIGNER_TOKEN=${token}`,
  `SIGNER_MNEMONIC_FILE=${keyFile}`, 'SIGNER_DATA_DIR=./.data', ...caps, '',
].join('\n'));
writeFileSync(apiEnv, [
  `MODE=${net}`, 'PORT=3000',
  `DATABASE_URL="postgresql://halley:halley_dev@localhost:5432/halley_${net}?schema=public"`,
  `REDIS_URL="redis://localhost:6379/${mainnet ? 3 : 2}"`,
  'WEB_ORIGIN="http://localhost:5173,http://localhost:5174"', 'ADMIN_ORIGIN="http://localhost:5175"',
  `JWT_SECRET="${rnd()}"`, `DATA_KEY_HEX="${rnd()}"`, 'DEMO_SEED=false',
  `SIGNER_URL=http://127.0.0.1:${signerPort}`, `SIGNER_TOKEN=${token}`,
  ...(mainnet ? ['# 0 = every withdrawal waits for an operator in the console.', 'AUTO_APPROVE_USD=0'] : []),
  '# Free key from trongrid.io — without it TronGrid rate-limits hard, especially on mainnet.', '# TRONGRID_API_KEY=', '',
].join('\n'));
console.log(`Wrote ${signerEnv}\nWrote ${apiEnv}\n`);

const r = spawnSync('corepack', ['pnpm', '--filter', '@halley/signer', 'run', 'init'], {
  cwd: root, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, SIGNER_MNEMONIC_FILE: keyFile },
});
if (r.status) process.exit(r.status);

console.log(`\nNext: corepack pnpm ${net}:db   then   corepack pnpm ${net}:signer   and   corepack pnpm ${net}:api`);
if (mainnet) {
  console.log(`
MAINNET moves real money, so both services refuse to start until a person adds one line to each file:

  apps/signer/.env.mainnet   MAINNET_ACK=I understand this signer controls real funds
  apps/api/.env.mainnet      MAINNET_ACK=I understand this API moves real funds

Back up apps/signer/.secrets/ offline before depositing anything. Whoever holds that file holds the funds.`);
}
