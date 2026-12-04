// MODE=mock chain identities: deterministic, checksum-valid demo addresses. Nothing here touches a real key:
// the seeds are public strings, so these addresses must never receive real funds.
import { ed25519 } from '@noble/curves/ed25519';
import { sha256 } from '@noble/hashes/sha256';
import { base58 } from '@scure/base';
import { toEip55, tronAddressFromHash } from './addresses';
import type { ChainId } from './catalog';

const enc = new TextEncoder();
const seedBytes = (chain: ChainId, seed: string) => sha256(enc.encode(`halley-mock|${chain}|${seed}`));
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export function mockAddress(chain: ChainId, seed: string): string {
  const h = seedBytes(chain, seed);
  if (chain === 'tron') return tronAddressFromHash(h.slice(0, 20));
  if (chain === 'sol') return base58.encode(ed25519.getPublicKey(h));
  return toEip55('0x' + hex(h.slice(0, 20)));
}

export function mockTxid(chain: ChainId, seed: string): string {
  const a = seedBytes(chain, 'tx|' + seed);
  if (chain === 'sol') return base58.encode(new Uint8Array([...a, ...sha256(a)]));
  return (chain === 'bnb' ? '0x' : '') + hex(a);
}

/** Stable per (account, chain) — §3.6. */
export const depositAddressFor = (accountId: string, chain: ChainId) => mockAddress(chain, `deposit:${accountId}`);

/** Fresh per withdrawal, never reused — §3.5. */
export const outboundAddressFor = (chain: ChainId, nonce: number) => mockAddress(chain, `outbound:${nonce}`);
