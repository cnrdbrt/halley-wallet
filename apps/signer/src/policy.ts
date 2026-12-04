// What the signer will and won't sign (HALLEY-SPEC §6.6). The API is treated as untrusted:
// even with the API fully compromised, funds can only leave custody through `outbound` keys,
// and those are capped per transaction and per rolling 24 h.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { CRYPTO_SYMBOLS, D, type ChainId, type CryptoSymbol, type KeyRole } from '@halley/shared';
import type { KeyRing } from './keys';

const keyRef = z.object({ role: z.enum(['hot', 'deposit', 'outbound']), index: z.number().int().min(0).max(2_000_000_000) });

export const intentSchema = z.object({
  chain: z.enum(['tron', 'sol', 'bnb']),
  from: keyRef,
  to: z.union([
    z.object({ kind: z.literal('external'), address: z.string().min(20).max(64) }),
    z.object({ kind: z.literal('own'), role: keyRef.shape.role, index: keyRef.shape.index }),
  ]),
  asset: z.enum(CRYPTO_SYMBOLS as [CryptoSymbol, ...CryptoSymbol[]]),
  /** Decimal string in asset units. */
  amount: z.string().regex(/^\d+(\.\d+)?$/),
  /** Withdrawal / deposit id — recorded in the signer's own journal. */
  ref: z.string().min(1).max(80),
});
export type Intent = z.infer<typeof intentSchema>;

export class PolicyError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}
export const deny = (code: string, message: string): never => {
  throw new PolicyError(code, message);
};

export type Caps = Record<CryptoSymbol, string>;
const DEFAULT_PER_TX: Caps = { USDT: '1000', TRX: '5000', SOL: '10', BNB: '2' };
const DEFAULT_DAILY: Caps = { USDT: '5000', TRX: '20000', SOL: '50', BNB: '10' };
/** Native coin the hot wallet may hand an address so it can pay for one transfer. */
export const GAS_TOPUP_CAP: Record<ChainId, string> = { tron: '100', sol: '0.02', bnb: '0.01' };

export function parseCaps(raw: string | undefined, fallback: Caps): Caps {
  if (!raw) return fallback;
  const parsed = z.record(z.string().regex(/^\d+(\.\d+)?$/)).parse(JSON.parse(raw));
  return { ...fallback, ...parsed } as Caps;
}

interface JournalRow {
  ts: number;
  chain: ChainId;
  from: string;
  to: string;
  asset: CryptoSymbol;
  amount: string;
  ref: string;
  external: boolean;
}

const DAY = 86_400_000;

export class Policy {
  private rows: JournalRow[] = [];

  constructor(
    private readonly keys: KeyRing,
    private readonly journalFile: string,
    readonly perTx: Caps = DEFAULT_PER_TX,
    readonly daily: Caps = DEFAULT_DAILY,
  ) {
    mkdirSync(dirname(journalFile), { recursive: true });
    if (existsSync(journalFile)) {
      const cutoff = Date.now() - DAY;
      for (const line of readFileSync(journalFile, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        const row = JSON.parse(line) as JournalRow;
        if (row.ts >= cutoff) this.rows.push(row);
      }
    }
  }

  /** Resolve the destination and enforce who may pay whom. Throws PolicyError when the intent is not allowed. */
  check(intent: Intent): { fromAddress: string; toAddress: string } {
    const from = this.keys.derive(intent.chain, intent.from.role as KeyRole, intent.from.index);
    const toAddress = intent.to.kind === 'own'
      ? this.keys.derive(intent.chain, intent.to.role as KeyRole, intent.to.index).address
      : intent.to.address;
    if (D(intent.amount).lte(0)) deny('BAD_AMOUNT', 'Amount must be positive');

    switch (intent.from.role) {
      case 'deposit': // sweeps only
        if (intent.to.kind !== 'own' || intent.to.role !== 'hot' || intent.to.index !== 0) deny('DEPOSIT_KEY_SWEEP_ONLY', 'Deposit keys may only pay the hot wallet');
        break;
      case 'hot': // funds one-time addresses, tops up gas for sweeps
        if (intent.to.kind !== 'own' || intent.to.role === 'hot') deny('HOT_KEY_INTERNAL_ONLY', 'The hot wallet may only pay Halley-derived addresses');
        break;
      case 'outbound': { // the only door out of custody; returning change to our own addresses is uncapped
        if (intent.to.kind !== 'external') break;
        const cap = D(this.perTx[intent.asset]);
        if (D(intent.amount).gt(cap)) deny('PER_TX_CAP', `Over the per-transaction cap of ${cap.toFixed()} ${intent.asset}`);
        const cutoff = Date.now() - DAY;
        const spent = this.rows.filter((r) => r.external && r.asset === intent.asset && r.ts >= cutoff).reduce((s, r) => s.plus(r.amount), D(0));
        if (spent.plus(intent.amount).gt(this.daily[intent.asset])) deny('DAILY_CAP', `Over the 24 h outflow cap of ${this.daily[intent.asset]} ${intent.asset}`);
        break;
      }
    }
    return { fromAddress: from.address, toAddress };
  }

  /** Append-only record, written before the signature is returned. */
  record(intent: Intent, fromAddress: string, toAddress: string) {
    const row: JournalRow = {
      ts: Date.now(), chain: intent.chain, from: fromAddress, to: toAddress, asset: intent.asset, amount: intent.amount,
      ref: intent.ref, external: intent.to.kind === 'external',
    };
    appendFileSync(this.journalFile, JSON.stringify(row) + '\n');
    this.rows.push(row);
  }
}
