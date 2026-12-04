// Recovery codes (HALLEY-SPEC §6.7): 16 chars from a 32-symbol alphabet (~80 bits),
// shown once in groups of 4, stored only as a hash, rotated on use.

export const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const RECOVERY_LENGTH = 16;

type RandomBytes = (n: number) => Uint8Array;

const defaultRandom: RandomBytes = (n) => {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
};

/** The alphabet has exactly 32 symbols, so masking 5 bits per byte is unbiased. */
export function generateRecoveryCode(randomBytes: RandomBytes = defaultRandom): string {
  const bytes = randomBytes(RECOVERY_LENGTH);
  let raw = '';
  for (let i = 0; i < RECOVERY_LENGTH; i++) raw += RECOVERY_ALPHABET[bytes[i] & 31];
  return formatRecoveryCode(raw);
}

/** Strip separators and upper-case: what gets hashed and compared. */
export const normalizeRecoveryCode = (v: string) => (v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export const formatRecoveryCode = (v: string) =>
  normalizeRecoveryCode(v).replace(/(.{4})(?=.)/g, '$1-');

export function recoveryCodeWellFormed(v: string): boolean {
  const n = normalizeRecoveryCode(v);
  return n.length === RECOVERY_LENGTH && [...n].every((c) => RECOVERY_ALPHABET.includes(c));
}
