import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ChainId, KeyRole } from '@halley/shared';
import { CONFIG, type Config } from '../config';
import type { TransferArgs } from './chain-adapter';

export class SignerRefused extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
  }
}

/** Talks to apps/signer. The signer re-checks every transaction, so a refusal here is final, not retryable. */
@Injectable()
export class SignerClient {
  private readonly log = new Logger('Signer');
  private readonly cache = new Map<string, string>();

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  private async post<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(this.config.SIGNER_URL + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.config.SIGNER_TOKEN}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string } } & T;
    if (res.status === 422 && json.error) {
      this.log.warn(`refused: ${json.error.code} — ${json.error.message}`);
      throw new SignerRefused(json.error.code, json.error.message);
    }
    if (!res.ok) throw new Error(`Signer ${path} failed with ${res.status}${json.error ? ` (${json.error.code})` : ''}`);
    return json;
  }

  async derive(chain: ChainId, role: KeyRole, index: number): Promise<string> {
    const key = `${chain}:${role}:${index}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const { address } = await this.post<{ address: string }>('/derive', { chain, role, index });
    this.cache.set(key, address);
    return address;
  }

  private intent(chain: ChainId, a: TransferArgs) {
    return {
      chain, asset: a.asset, amount: a.amount, ref: a.ref,
      from: { role: a.from.role, index: a.from.index },
      to: a.to.kind === 'external' ? { kind: 'external', address: a.to.address } : { kind: 'own', role: a.to.role, index: a.to.index },
    };
  }

  signTron = (a: TransferArgs, tx: unknown) => this.post<{ signature: string }>('/sign/tron', { intent: this.intent('tron', a), tx });
  signEvm = (a: TransferArgs, tx: unknown) => this.post<{ rawTransaction: `0x${string}` }>('/sign/evm', { intent: this.intent('bnb', a), tx });
  signSolana = (a: TransferArgs, message: string) => this.post<{ signature: string }>('/sign/solana', { intent: this.intent('sol', a), tx: { message } });

  async health(): Promise<{ ok: boolean; mode?: string }> {
    try {
      const res = await fetch(this.config.SIGNER_URL + '/health', { signal: AbortSignal.timeout(5000) });
      return (await res.json()) as { ok: boolean; mode?: string };
    } catch {
      return { ok: false };
    }
  }
}
