// Money rules (HALLEY-SPEC §3.9): amounts are decimal strings over the wire,
// DECIMAL(38,18) in the DB and bigint minor units on chain. Never floats.
import Decimal from 'decimal.js';

Decimal.set({ precision: 60, rounding: Decimal.ROUND_DOWN, toExpNeg: -40, toExpPos: 60 });

export { Decimal };
export type Amount = string;

export const D = (v: Decimal.Value | null | undefined): Decimal => new Decimal(v || 0);

const AMOUNT_RE = /^\d+(\.\d+)?$/;

/** A positive-or-zero plain decimal string ("12", "0.5"). No signs, exponents or separators. */
export const isAmountString = (v: unknown): v is Amount => typeof v === 'string' && AMOUNT_RE.test(v);

/** Parse free-form user input ("", ".", "12.") into a Decimal; invalid input is zero. */
export function parseAmountInput(v: string): Decimal {
  const s = (v || '').trim();
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') return new Decimal(0);
  return new Decimal(s.startsWith('.') ? '0' + s : s);
}

/** Keep only digits and a single dot — what the amount inputs accept. */
export function sanitizeAmountInput(v: string): string {
  const s = v.replace(/[^0-9.]/g, '');
  const i = s.indexOf('.');
  return i === -1 ? s : s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
}

/** Truncate (never round up) to the asset's decimals and return a wire string. */
export function toWire(v: Decimal.Value, decimals: number): Amount {
  return D(v).toDecimalPlaces(decimals, Decimal.ROUND_DOWN).toFixed();
}

export function toMinorUnits(v: Decimal.Value, decimals: number): bigint {
  return BigInt(D(v).mul(D(10).pow(decimals)).toDecimalPlaces(0, Decimal.ROUND_DOWN).toFixed());
}

export function fromMinorUnits(v: bigint, decimals: number): Amount {
  return D(v.toString()).div(D(10).pow(decimals)).toFixed();
}
