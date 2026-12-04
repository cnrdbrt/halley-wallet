import { existsSync, readFileSync } from 'node:fs';
import { loadConfig } from './config';
import { KeyRing } from './keys';
import { Policy } from './policy';
import { createSignerServer } from './server';

const config = loadConfig();
if (!existsSync(config.mnemonicFile)) {
  console.error(`[signer] No key file at ${config.mnemonicFile}. Create one with:  corepack pnpm signer:init`);
  process.exit(1);
}
const keys = new KeyRing(readFileSync(config.mnemonicFile, 'utf8'));
const policy = new Policy(keys, config.journalFile, config.perTx, config.daily);

createSignerServer({ token: config.SIGNER_TOKEN, keys, policy, networks: config.networks, mode: config.MODE })
  .listen(config.SIGNER_PORT, config.SIGNER_HOST, () => {
    console.log(`[signer] ${config.MODE} · listening on http://${config.SIGNER_HOST}:${config.SIGNER_PORT}`);
    for (const chain of ['tron', 'sol', 'bnb'] as const) console.log(`[signer] hot wallet ${chain}: ${keys.derive(chain, 'hot', 0).address}`);
    console.log(`[signer] outbound caps per tx ${JSON.stringify(config.perTx)} · per 24h ${JSON.stringify(config.daily)}`);
  });
