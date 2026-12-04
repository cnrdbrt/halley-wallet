// Quote math (HALLEY-SPEC §3.3, §6.2): rate = mid × (1 − spread_bps / 10000).
// The spread is the only revenue and lives inside the rate — it is never shown as a fee.
import { D, Decimal, toWire, type Amount } from './money';

export const QUOTE_TTL_MS = 30_000;

export interface QuoteInput {
  /** USD mid price of the asset being paid. */
  priceFromUsd: Decimal.Value;
  /** USD mid price of the asset being received. */
  priceToUsd: Decimal.Value;
  amountIn: Decimal.Value;
  spreadBps: number;
  toDecimals: number;
}

export interface QuoteResult {
  mid: Amount;
  rate: Amount;
  amountOut: Amount;
  /** Spread revenue, denominated in the received asset. */
  spreadRevenue: Amount;
}

export function computeQuote(q: QuoteInput): QuoteResult {
  const pFrom = D(q.priceFromUsd);
  const pTo = D(q.priceToUsd);
  if (pFrom.lte(0) || pTo.lte(0)) throw new Error('Price unavailable');
  if (!Number.isInteger(q.spreadBps) || q.spreadBps < 0 || q.spreadBps >= 10_000) {
    throw new Error('Invalid spread');
  }
  const amountIn = D(q.amountIn);
  if (amountIn.lte(0)) throw new Error('Amount must be positive');

  const mid = pFrom.div(pTo);
  const rate = mid.mul(D(1).minus(D(q.spreadBps).div(10_000)));
  const amountOut = D(toWire(amountIn.mul(rate), q.toDecimals));
  const atMid = D(toWire(amountIn.mul(mid), q.toDecimals));
  return {
    mid: mid.toSignificantDigits(18).toFixed(),
    rate: rate.toSignificantDigits(18).toFixed(),
    amountOut: amountOut.toFixed(),
    spreadRevenue: Decimal.max(atMid.minus(amountOut), 0).toFixed(),
  };
}
