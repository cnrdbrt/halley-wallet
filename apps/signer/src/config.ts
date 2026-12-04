import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { resolveNetworks } from '@halley/shared';
import { parseCaps } from './policy';

// ENV_FILE lets one checkout hold several environments side by side (.env, .env.testnet, …).
const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const schema = z.object({
  MODE: z.enum(['testnet', 'mainnet']),
  SIGNER_PORT: z.coerce.number().default(4100),
  /** Bind address. Keep it on loopback / a private subnet — the signer must never face the internet. */
  SIGNER_HOST: z.string().default('127.0.0.1'),
  /** Shared secret the API presents as a bearer token. mTLS replaces this in production. */
  SIGNER_TOKEN: z.string().min(32),
  SIGNER_MNEMONIC_FILE: z.string().default('./.secrets/mnemonic.txt'),
  SIGNER_DATA_DIR: z.string().default('./.data'),
  SIGNER_MAX_PER_TX: z.string().optional(),
  SIGNER_MAX_DAILY: z.string().optional(),
  /** Must be set to exactly MAINNET_ACK_PHRASE before the signer will hold mainnet keys. */
  MAINNET_ACK: z.string().optional(),
});

export const MAINNET_ACK_PHRASE = 'I understand this signer controls real funds';

export function loadConfig() {
  const env = schema.parse(process.env);
  if (env.MODE === 'mainnet' && env.MAINNET_ACK !== MAINNET_ACK_PHRASE) {
    throw new Error(`MODE=mainnet needs MAINNET_ACK="${MAINNET_ACK_PHRASE}"`);
  }
  return {
    ...env,
    mnemonicFile: resolve(process.cwd(), env.SIGNER_MNEMONIC_FILE),
    journalFile: resolve(process.cwd(), env.SIGNER_DATA_DIR, `journal-${env.MODE}.jsonl`),
    networks: resolveNetworks(env.MODE, process.env),
    perTx: parseCaps(env.SIGNER_MAX_PER_TX, { USDT: '1000', TRX: '5000', SOL: '10', BNB: '2' }),
    daily: parseCaps(env.SIGNER_MAX_DAILY, { USDT: '5000', TRX: '20000', SOL: '50', BNB: '10' }),
  };
}
export type SignerConfig = ReturnType<typeof loadConfig>;
