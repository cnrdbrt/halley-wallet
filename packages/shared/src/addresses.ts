// Per-chain address validation (HALLEY-SPEC §5.6). Used client-side for early
// feedback and server-side as the authoritative check.
import { ed25519 } from '@noble/curves/ed25519';
import { sha256 } from '@noble/hashes/sha256';
import { keccak_256 } from '@noble/hashes/sha3';
import { base58 } from '@scure/base';
import type { ChainId } from './catalog';

const TRON_PREFIX = 0x41;

function tryBase58(addr: string): Uint8Array | null {
  try {
    return base58.decode(addr);
  } catch {
    return null;
  }
}

/** Tron: base58check, 34 chars starting with `T` (0x41 version byte + 20-byte hash + 4-byte checksum). */
export function tronAddressValid(addr: string): boolean {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr)) return false;
  const raw = tryBase58(addr);
  if (!raw || raw.length !== 25 || raw[0] !== TRON_PREFIX) return false;
  const check = sha256(sha256(raw.slice(0, 21)));
  return check[0] === raw[21] && check[1] === raw[22] && check[2] === raw[23] && check[3] === raw[24];
}

/** Solana: base58, decodes to a 32-byte ed25519 public key that is on the curve. */
export function solanaAddressValid(addr: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) return false;
  const raw = tryBase58(addr);
  if (!raw || raw.length !== 32) return false;
  try {
    ed25519.ExtendedPoint.fromHex(raw);
    return true;
  } catch {
    return false;
  }
}

export function toEip55(addr: string): string {
  const lower = addr.replace(/^0x/i, '').toLowerCase();
  const hash = keccak_256(new TextEncoder().encode(lower));
  let out = '0x';
  for (let i = 0; i < 40; i++) {
    const nibble = i % 2 === 0 ? hash[i >> 1] >> 4 : hash[i >> 1] & 0x0f;
    out += nibble >= 8 ? lower[i].toUpperCase() : lower[i];
  }
  return out;
}

/** BNB Chain: `0x` + 40 hex. All-lower / all-upper accepted; mixed case must be a valid EIP-55 checksum. */
export function bnbAddressValid(addr: string): boolean {
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return false;
  const body = addr.slice(2);
  if (body === body.toLowerCase() || body === body.toUpperCase()) return true;
  return toEip55(addr) === addr;
}

export function validateAddress(chain: ChainId, addr: string): boolean {
  const a = addr.trim();
  if (chain === 'tron') return tronAddressValid(a);
  if (chain === 'sol') return solanaAddressValid(a);
  return bnbAddressValid(a);
}

/** Encode a 20-byte hash as a Tron base58check address. */
export function tronAddressFromHash(hash20: Uint8Array): string {
  const payload = new Uint8Array(21);
  payload[0] = TRON_PREFIX;
  payload.set(hash20.slice(0, 20), 1);
  const check = sha256(sha256(payload)).slice(0, 4);
  const full = new Uint8Array(25);
  full.set(payload);
  full.set(check, 21);
  return base58.encode(full);
}
