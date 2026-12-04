import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const sha256Hex = (v: string) => createHash('sha256').update(v).digest('hex');
export const hmacHex = (key: Buffer, v: string) => createHmac('sha256', key).update(v).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

export const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** AES-256-GCM, output = iv(12) | tag(16) | ciphertext. Stands in for KMS envelope encryption in dev. */
export function seal(key: Buffer, plaintext: string): Uint8Array<ArrayBuffer> {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(plaintext, 'utf8'), c.final()]);
  // Copied into a plain ArrayBuffer-backed array: that is what Prisma's Bytes type accepts.
  return new Uint8Array(Buffer.concat([iv, c.getAuthTag(), body]));
}

export function open(key: Buffer, sealed: Uint8Array): string {
  const buf = Buffer.from(sealed);
  const d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
}
