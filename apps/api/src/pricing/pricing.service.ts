// PricingService (HALLEY-SPEC §6.2). MODE=mock uses the deterministic mock market from
// @halley/shared; real sources (Binance/Coinbase/Kraken median, ECB, MEP) plug in behind PriceSource.
import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  ALL_ASSETS, QUOTE_TTL_MS, assetStats, change24h, computeQuote, getAsset, isCrypto, priceMap, priceOf, toWire,
  type AssetStats, type AssetSymbol, type CryptoSymbol, type PriceMap,
} from '@halley/shared';
import { fail } from '../common/api-exception';
import { CONFIG, type Config } from '../config';
import { LivePriceSource } from './live-price.source';
import { EventsService } from '../infra/events.service';
import { PrismaService } from '../infra/prisma.service';

@Injectable()
export class PricingService implements OnModuleInit, OnModuleDestroy {
  /** Null in mock mode, where the deterministic mock market from @halley/shared is used instead. */
  private readonly live: LivePriceSource | null;
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(CONFIG) config: Config,
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {
    // Real money is only ever priced from live data, and on mainnet from at least two sources.
    this.live = config.isMock ? null : new LivePriceSource(config.MODE === 'mainnet' ? 2 : 1);
  }

  async onModuleInit() {
    await this.live?.start();
    this.timer = setInterval(() => this.events.broadcast({ type: 'price.tick' }), 5000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
    this.live?.stop();
  }

  /** USD mid. Throws 503 when there is no fresh price — nothing may be quoted, valued or limited off a stale one. */
  price(sym: AssetSymbol): number {
    if (!this.live) return priceOf(sym);
    const p = this.live.priceUsd(sym);
    return p ?? fail('PRICES_STALE', `The ${sym} price is temporarily unavailable`, undefined, 503);
  }

  /** Like price(), but for read-only screens: a missing price becomes 0 instead of an error. */
  priceOrZero(sym: AssetSymbol): number {
    return this.live ? (this.live.priceUsd(sym) ?? 0) : priceOf(sym);
  }

  prices(): PriceMap {
    if (!this.live) return priceMap();
    const out = {} as PriceMap;
    for (const a of ALL_ASSETS) out[a.symbol] = String(this.priceOrZero(a.symbol));
    return out;
  }

  change24h(sym: AssetSymbol): number {
    if (!this.live) return change24h(sym);
    return isCrypto(sym) ? (this.live.statsFor(sym)?.change24h ?? 0) : 0;
  }

  stats(symbol: CryptoSymbol): AssetStats {
    if (!this.live) return assetStats(symbol);
    return this.live.statsFor(symbol) ?? fail('STATS_UNAVAILABLE', 'Market data is temporarily unavailable', undefined, 503);
  }

  /** Most specific rule wins: exact pair before "*", for the user's tier. */
  async spreadBps(fromAsset: string, toAsset: string, operation: 'CONVERT' | 'SEND' | 'CASH', tier: number): Promise<number> {
    const rules = await this.prisma.spreadRule.findMany({
      where: { operation, tier: { lte: tier }, pair: { in: [`${fromAsset}/${toAsset}`, '*'] } },
      orderBy: { tier: 'desc' },
    });
    const rule = rules.find((r) => r.pair !== '*') ?? rules[0];
    if (!rule) fail('NO_SPREAD_RULE', 'Conversions are temporarily unavailable', undefined, 503);
    return rule!.bps;
  }

  /** rate = mid × (1 − bps/10000), locked for 30 s (§3.3). The spread never leaves the server. */
  async quote(args: { userId: string; accountId: string; tier: number; fromAsset: AssetSymbol; toAsset: AssetSymbol; amountIn: string }) {
    const amountIn = toWire(args.amountIn, getAsset(args.fromAsset).decimals);
    const spreadBps = await this.spreadBps(args.fromAsset, args.toAsset, 'CONVERT', args.tier);
    const q = computeQuote({
      priceFromUsd: this.price(args.fromAsset), priceToUsd: this.price(args.toAsset), amountIn, spreadBps,
      toDecimals: getAsset(args.toAsset).decimals,
    });
    return this.prisma.quote.create({
      data: {
        userId: args.userId, accountId: args.accountId, fromAsset: args.fromAsset, toAsset: args.toAsset, amountIn,
        amountOut: q.amountOut, rate: q.rate, spreadRevenue: q.spreadRevenue, spreadBps,
        expiresAt: new Date(Date.now() + QUOTE_TTL_MS),
      },
    });
  }
}
