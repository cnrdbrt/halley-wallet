// RFC 6238 TOTP (SHA-1, 6 digits, 30 s) — the API uses otplib with the same parameters (§6.7).
import { hmac } from '@noble/hashes/hmac';
import { sha1 } from '@noble/hashes/sha1';
import { base32 } from '@scure/base';

const STEP_MS = 30_000;

export function generateTotpSecret(): string {
  const raw = new Uint8Array(20);
  globalThis.crypto.getRandomValues(raw);
  return base32.encode(raw).replace(/=+$/, '');
}

const decodeSecret = (secret: string) => {
  const s = secret.replace(/\s/g, '').toUpperCase();
  return base32.decode(s + '='.repeat((8 - (s.length % 8)) % 8));
};

export function totpCode(secret: string, atMs = Date.now()): string {
  let counter = Math.floor(atMs / STEP_MS);
  const msg = new Uint8Array(8);
  for (let i = 7; i >= 0; i--) {
    msg[i] = counter & 0xff;
    counter = Math.floor(counter / 256);
  }
  const mac = hmac(sha1, decodeSecret(secret), msg);
  const o = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}

/** Accepts the current step ±`window` steps. */
export function totpVerify(secret: string, code: string, atMs = Date.now(), window = 1): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  for (let w = -window; w <= window; w++) {
    if (totpCode(secret, atMs + w * STEP_MS) === code) return true;
  }
  return false;
}

export const otpauthUrl = (secret: string, label: string, issuer = 'Halley') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(label)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;

/** "JBSWY3DPEHPK3PXP" → "JBSW Y3DP EHPK 3PXP". */
export const groupSecret = (secret: string) => secret.replace(/(.{4})(?=.)/g, '$1 ');
