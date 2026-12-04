// MODE=mock market data: prototype prices with a small deterministic wobble so quotes,
// totals and the 10 s quote refresh behave like the real feed.
import { getCrypto, type AssetSymbol, type CryptoSymbol } from './catalog';
import type { AssetStats, PriceMap } from './dto';
import { D } from './money';

const BASE: Record<AssetSymbol, number> = {
  USDT: 1, TRX: 0.121, SOL: 148, BNB: 590, USD: 1, EUR: 1.08, ARS: 1 / 1350,
};
const CHANGE_24H: Record<CryptoSymbol, number> = { USDT: 0, TRX: 2.4, SOL: 3.1, BNB: 0.6 };
const WOBBLE: Partial<Record<AssetSymbol, number>> = { TRX: 1, SOL: 2, BNB: 3 };

const MARKET: Record<CryptoSymbol, { mcap: string; low: number; high: number; chg7: number }> = {
  USDT: { mcap: '168400000000', low: 0.999, high: 1.001, chg7: 0 },
  TRX: { mcap: '10400000000', low: 0.117, high: 0.123, chg7: 5.2 },
  SOL: { mcap: '71800000000', low: 142.1, high: 151.3, chg7: -2.4 },
  BNB: { mcap: '85100000000', low: 581, high: 596, chg7: 1.9 },
};

export function priceOf(sym: AssetSymbol, now = Date.now()): number {
  const phase = WOBBLE[sym];
  if (!phase) return BASE[sym];
  const t = now / 1000;
  const drift = 0.0015 * Math.sin(t / 41 + phase) + 0.0006 * Math.sin(t / 9 + phase * 2);
  return BASE[sym] * (1 + drift);
}

const wire = (n: number) => D(n).toSignificantDigits(12).toFixed();

export function priceMap(now = Date.now()): PriceMap {
  const out = {} as PriceMap;
  for (const sym of Object.keys(BASE) as AssetSymbol[]) out[sym] = wire(priceOf(sym, now));
  return out;
}

export const change24h = (sym: AssetSymbol) => (sym in CHANGE_24H ? CHANGE_24H[sym as CryptoSymbol] : 0);

function hash(str: string) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

export function assetStats(symbol: CryptoSymbol): AssetStats {
  const price = priceOf(symbol);
  const mk = MARKET[symbol];
  // Same synthetic 7-day walk as the prototype, ending on the live price.
  let v = price * (1 - mk.chg7 / 100);
  let hh = hash('spark' + symbol);
  const n = 28;
  const vals: number[] = [];
  for (let i = 0; i < n; i++) {
    hh = (hh ^ (hh << 13)) >>> 0;
    hh = (hh ^ (hh >>> 17)) >>> 0;
    hh = (hh ^ (hh << 5)) >>> 0;
    const noise = ((hh % 1000) / 1000 - 0.5) * 0.02 * price;
    v = v + (price - v) / (n - i) + noise;
    vals.push(i === n - 1 ? price : v);
  }
  return {
    symbol,
    price: wire(price),
    change24h: CHANGE_24H[symbol],
    change7d: mk.chg7,
    range24h: { low: wire(mk.low), high: wire(mk.high) },
    marketCap: mk.mcap,
    sparkline7d: vals,
    chains: getCrypto(symbol).chains,
  };
}
