// Real market data (HALLEY-SPEC §6.2): median of independent public sources, refreshed every
// 10 s, stale after 60 s. No API keys needed. A quote is only ever made from a fresh median.
import { Logger } from '@nestjs/common';
import type { AssetStats, AssetSymbol, CryptoSymbol } from '@halley/shared';
import { getCrypto } from '@halley/shared';

type Prices = Partial<Record<AssetSymbol, number>>;
const CRYPTO: CryptoSymbol[] = ['USDT', 'TRX', 'SOL', 'BNB'];
const GECKO_ID: Record<CryptoSymbol, string> = { USDT: 'tether', TRX: 'tron', SOL: 'solana', BNB: 'binancecoin' };

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status}`);
  return (await res.json()) as T;
}

const SOURCES: Record<string, () => Promise<Prices>> = {
  async kraken() {
    const r = await getJson<{ result: Record<string, { c: [string] }> }>('https://api.kraken.com/0/public/Ticker?pair=SOLUSD,TRXUSD,BNBUSD,USDTUSD');
    const pick = (k: string) => Number(Object.entries(r.result).find(([name]) => name.includes(k))?.[1].c[0]);
    return { SOL: pick('SOL'), TRX: pick('TRX'), BNB: pick('BNB'), USDT: pick('USDT') };
  },
  async okx() {
    // Quoted in USDT; converted with the USDT/USD median afterwards.
    const out: Prices = {};
    for (const sym of ['SOL', 'TRX', 'BNB'] as const) {
      const r = await getJson<{ data: { last: string }[] }>(`https://www.okx.com/api/v5/market/ticker?instId=${sym}-USDT`);
      out[sym] = Number(r.data[0]?.last);
    }
    return out;
  },
  async coinbase() {
    const out: Prices = {};
    for (const sym of ['SOL', 'USDT'] as const) {
      const r = await getJson<{ data: { amount: string } }>(`https://api.coinbase.com/v2/prices/${sym}-USD/spot`);
      out[sym] = Number(r.data.amount);
    }
    return out;
  },
  async coingecko() {
    const r = await getJson<Record<string, { usd: number }>>(`https://api.coingecko.com/api/v3/simple/price?ids=${Object.values(GECKO_ID).join(',')}&vs_currencies=usd`);
    return Object.fromEntries(CRYPTO.map((s) => [s, r[GECKO_ID[s]]?.usd])) as Prices;
  },
};
const USDT_QUOTED = new Set(['okx']);

const FIAT_SOURCES: Record<string, () => Promise<Prices>> = {
  async erapi() {
    const r = await getJson<{ rates: Record<string, number> }>('https://open.er-api.com/v6/latest/USD');
    return { EUR: 1 / r.rates.EUR };
  },
  async frankfurter() {
    const r = await getJson<{ rates: { USD: number } }>('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD');
    return { EUR: r.rates.USD };
  },
  // ARS uses the MEP ("bolsa") dollar — the rate a resident can actually transact at (spec §6.2 default).
  async dolarapi() {
    const r = await getJson<{ compra: number; venta: number }>('https://dolarapi.com/v1/dolares/bolsa');
    return { ARS: 1 / ((r.compra + r.venta) / 2) };
  },
};

const median = (xs: number[]) => {
  const s = xs.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!s.length) return NaN;
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export class LivePriceSource {
  private readonly log = new Logger('Prices');
  private prices: Prices = { USD: 1 };
  private updated: Partial<Record<AssetSymbol, number>> = { USD: Date.now() };
  private stats = new Map<CryptoSymbol, AssetStats>();
  private timers: NodeJS.Timeout[] = [];

  /** @param minSources how many independent sources must agree on a crypto price (2 on mainnet). */
  constructor(private readonly minSources: number) {}

  async start() {
    await Promise.all([this.refreshCrypto(), this.refreshFiat(), this.refreshStats()]);
    this.timers = [
      setInterval(() => void this.refreshCrypto(), 10_000),
      setInterval(() => void this.refreshFiat(), 5 * 60_000),
      setInterval(() => void this.refreshStats(), 5 * 60_000),
    ];
    this.timers.forEach((t) => t.unref());
  }
  stop() {
    this.timers.forEach(clearInterval);
  }

  private async gather(sources: Record<string, () => Promise<Prices>>) {
    const names = Object.keys(sources);
    const results = await Promise.allSettled(names.map((n) => sources[n]()));
    return results.flatMap((r, i) => (r.status === 'fulfilled' ? [{ name: names[i], prices: r.value }] : []));
  }

  private async refreshCrypto() {
    const got = await this.gather(SOURCES);
    const usdt = median(got.filter((g) => !USDT_QUOTED.has(g.name)).map((g) => g.prices.USDT ?? NaN));
    const now = Date.now();
    if (Number.isFinite(usdt) && Math.abs(usdt - 1) < 0.05) { this.prices.USDT = usdt; this.updated.USDT = now; }
    for (const sym of ['TRX', 'SOL', 'BNB'] as const) {
      const quotes = got.map((g) => (g.prices[sym] ?? NaN) * (USDT_QUOTED.has(g.name) ? (this.prices.USDT ?? 1) : 1)).filter((x) => x > 0);
      const m = median(quotes);
      // Sources that disagree by more than 5% mean something is wrong somewhere: keep the old price and let it go stale.
      const spreadOk = quotes.length > 0 && (Math.max(...quotes) - Math.min(...quotes)) / m < 0.05;
      if (quotes.length >= this.minSources && spreadOk) { this.prices[sym] = m; this.updated[sym] = now; }
      else this.log.warn(`${sym}: ${quotes.length} usable source(s)${spreadOk ? '' : ', disagreeing'} — price not updated`);
    }
  }

  private async refreshFiat() {
    const got = await this.gather(FIAT_SOURCES);
    const now = Date.now();
    for (const sym of ['EUR', 'ARS'] as const) {
      // First source that answers wins; fiat moves slowly enough for that. ARS has a single source on purpose:
      // falling back to a different kind of dollar rate would silently misprice every ARS conversion.
      const hit = got.find((g) => Number.isFinite(g.prices[sym]));
      if (hit) { this.prices[sym] = hit.prices[sym]; this.updated[sym] = now; }
    }
  }

  private async refreshStats() {
    try {
      const rows = await getJson<{
        id: string; current_price: number; market_cap: number; high_24h: number; low_24h: number;
        price_change_percentage_24h_in_currency: number; price_change_percentage_7d_in_currency: number; sparkline_in_7d: { price: number[] };
      }[]>(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${Object.values(GECKO_ID).join(',')}&sparkline=true&price_change_percentage=24h,7d`);
      for (const sym of CRYPTO) {
        const r = rows.find((x) => x.id === GECKO_ID[sym]);
        if (!r) continue;
        const spark = r.sparkline_in_7d.price;
        this.stats.set(sym, {
          symbol: sym, price: String(r.current_price), change24h: r.price_change_percentage_24h_in_currency ?? 0,
          change7d: r.price_change_percentage_7d_in_currency ?? 0, range24h: { low: String(r.low_24h), high: String(r.high_24h) },
          marketCap: String(Math.round(r.market_cap)), chains: getCrypto(sym).chains,
          sparkline7d: spark.filter((_, i) => i % Math.ceil(spark.length / 28) === 0),
        });
      }
    } catch (e) {
      this.log.warn(`Market stats unavailable: ${(e as Error).message}`);
    }
  }

  priceUsd(sym: AssetSymbol): number | null {
    const at = this.updated[sym];
    const maxAge = sym === 'EUR' || sym === 'ARS' ? 30 * 60_000 : 60_000;
    if (sym !== 'USD' && (!at || Date.now() - at > maxAge)) return null;
    return this.prices[sym] ?? null;
  }

  statsFor(sym: CryptoSymbol): AssetStats | null {
    const s = this.stats.get(sym);
    const live = this.priceUsd(sym);
    return s ? { ...s, price: String(live ?? s.price) } : null;
  }
}
