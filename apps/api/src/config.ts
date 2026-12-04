import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { resolveNetworks, type ChainId, type NetworkInfo } from '@halley/shared';

// ENV_FILE lets one checkout hold several environments side by side (.env, .env.testnet, …).
const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const bool = (def: 'true' | 'false') => z.enum(['true', 'false']).default(def).transform((v) => v === 'true');

const schema = z.object({
  /** mock = simulated chains and rails · testnet / mainnet = real chains through apps/signer. */
  MODE: z.enum(['mock', 'testnet', 'mainnet']).default('mock'),
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  ADMIN_ORIGIN: z.string().default('http://localhost:5175'),
  /** Refresh-cookie Path. Use /api/auth when the API is reverse-proxied under /api. */
  COOKIE_PATH: z.string().default('/auth'),
  JWT_SECRET: z.string().min(32),
  /** 32-byte key (hex) for data encrypted at rest — TOTP secrets, recovery lookups. KMS in production. */
  DATA_KEY_HEX: z.string().regex(/^[0-9a-fA-F]{64}$/),
  DEMO_SEED: bool('false'),
  MOCK_WITHDRAWAL_MS: z.coerce.number().default(8_000),
  MOCK_FIAT_MS: z.coerce.number().default(30_000),

  // ---- real chains ----
  SIGNER_URL: z.string().default('http://127.0.0.1:4100'),
  SIGNER_TOKEN: z.string().optional(),
  TRONGRID_API_KEY: z.string().optional(),
  MAINNET_ACK: z.string().optional(),
  /** Chain + settlement workers run inside the API process unless this is false (then run `start:worker`). */
  RUN_WORKERS: bool('true'),
  /** Withdrawals worth more than this (USD) wait for an admin. 0 = every withdrawal needs approval. */
  AUTO_APPROVE_USD: z.coerce.number().min(0).default(250),
  DEPOSIT_SCAN_MS: z.coerce.number().default(20_000),
  /** Testing convenience: `false` lets operators sign in with email + password only. Refused on mainnet. */
  ADMIN_REQUIRE_TOTP: bool('true'),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_BOT_USERNAME: z.string().default('halleywalletbot'),
  TELEGRAM_WEBHOOK_URL: z.string().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  CRYPTOCARDIUM_API_KEY: z.string().optional(),
  CRYPTOCARDIUM_API_URL: z.string().default('https://api.cryptocardium.com/v1'),
  CRYPTOCARDIUM_WEBHOOK_URL: z.string().optional(),
  CRYPTOCARDIUM_SIGNING_SECRET: z.string().optional(),
  /** WebAuthn RP id — hostname only, e.g. wallet.hardallow.online or localhost. */
  WEBAUTHN_RP_ID: z.string().default('localhost'),
  WEBAUTHN_RP_NAME: z.string().default('Halley'),
  WEBAUTHN_ORIGIN: z.string().optional(),
});

export const MAINNET_ACK_PHRASE = 'I understand this API moves real funds';

export type Config = z.infer<typeof schema> & {
  isProd: boolean;
  isMock: boolean;
  /** Real-chain network table; null in mock mode. */
  networks: Record<ChainId, NetworkInfo> | null;
  /** Features that are only honest in mock mode until their real integrations land. */
  features: { cash: boolean; imports: boolean; telegram: boolean; cards: boolean; passkeys: boolean };
  /** Relying Party for WebAuthn (passkeys). */
  webauthn: { rpID: string; rpName: string; origin: string };
};

export function loadConfig(): Config {
  const env = schema.parse(process.env);
  const isProd = env.NODE_ENV === 'production';
  const isMock = env.MODE === 'mock';
  if (isProd && (env.JWT_SECRET.startsWith('dev-only') || /^0001020304/.test(env.DATA_KEY_HEX))) {
    throw new Error('Refusing to start in production with development secrets');
  }
  if (!isMock && (!env.SIGNER_TOKEN || env.SIGNER_TOKEN.length < 32)) {
    throw new Error(`MODE=${env.MODE} needs SIGNER_TOKEN (32+ chars, same value as apps/signer)`);
  }
  if (env.MODE === 'mainnet' && env.MAINNET_ACK !== MAINNET_ACK_PHRASE) {
    throw new Error(`MODE=mainnet needs MAINNET_ACK="${MAINNET_ACK_PHRASE}"`);
  }
  if (env.MODE === 'mainnet' && !env.ADMIN_REQUIRE_TOTP) {
    throw new Error('ADMIN_REQUIRE_TOTP=false is not allowed on mainnet: the console approves real withdrawals');
  }
  return {
    ...env,
    // Demo balances are play money: they must never exist next to real chains.
    DEMO_SEED: isMock && env.DEMO_SEED,
    isProd,
    isMock,
    networks: isMock ? null : resolveNetworks(env.MODE as 'testnet' | 'mainnet', process.env),
    // MockRail would mint free fiat and mock imports free crypto; both stay off on real chains
    // until the PSP integration and the real sweep worker exist.
    // Telegram is live when a bot token is configured (real OTP via @bot). Mock still accepts any
    // 6 digits so the in-repo tests work without Telegram.
    features: {
      cash: isMock, imports: isMock, telegram: isMock || !!env.TELEGRAM_BOT_TOKEN,
      cards: isMock || !!env.CRYPTOCARDIUM_API_KEY,
      passkeys: true,
    },
    webauthn: {
      rpID: env.WEBAUTHN_RP_ID,
      rpName: env.WEBAUTHN_RP_NAME,
      origin: env.WEBAUTHN_ORIGIN ?? env.WEB_ORIGIN.split(',')[0]!.trim(),
    },
  };
}

export const CONFIG = Symbol('CONFIG');
