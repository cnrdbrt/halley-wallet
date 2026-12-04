// Solvency monitor (HALLEY-SPEC §3.2): for every crypto asset, what users are owed must be covered by
// what Halley can actually point to on-chain. Runs every minute on real networks; the result feeds
// the admin dashboard and, on a shortfall, can pause withdrawals.
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { CRYPTO_SYMBOLS, D, type CryptoSymbol } from '@halley/shared';
import { ChainsService } from '../chains/chains.service';
import { CONFIG, type Config } from '../config';
import { PrismaService } from '../infra/prisma.service';
import { RedisService } from '../infra/redis.service';
import { SettlementService } from '../jobs/settlement.service';
import { SettingsService } from '../settings/settings.service';

export interface SolvencyRow {
  asset: CryptoSymbol;
  /** Σ user balances + funds reserved for withdrawals in flight. */
  liabilities: string;
  hot: Record<string, string>;
  /** Credited deposits still sitting on deposit addresses. */
  unswept: string;
  /** Funds on one-time addresses for withdrawals between funding and confirmation. */
  inFlight: string;
  covered: boolean;
}
export interface SolvencyReport {
  at: number;
  ok: boolean;
  rows: SolvencyRow[];
  error?: string;
}

const KEY = 'solvency:report';
/** Rounding, dust and gas leftovers: a shortfall smaller than this fraction is not an alarm. */
const TOLERANCE = 0.001;

@Injectable()
export class SolvencyService implements OnModuleInit {
  private readonly log = new Logger('Solvency');

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly chains: ChainsService,
    private readonly jobs: SettlementService,
    private readonly settings: SettingsService,
  ) {}

  async onModuleInit() {
    this.jobs.register('SOLVENCY', () => this.check().then(() => undefined));
    if (!this.config.isMock && this.config.RUN_WORKERS) await this.jobs.every('SOLVENCY', 60_000);
  }

  latest = () => this.redis.getJson<SolvencyReport>(KEY);

  async check(): Promise<SolvencyReport> {
    const rows: SolvencyRow[] = [];
    try {
      for (const asset of CRYPTO_SYMBOLS) {
        const owed = await this.prisma.balance.aggregate({
          _sum: { amount: true }, where: { ledgerAccount: { asset, kind: { in: ['USER', 'PENDING_WITHDRAWAL'] } } },
        });
        const liabilities = D(owed._sum.amount?.toString() ?? 0);

        const hot: Record<string, string> = {};
        let onChain = D(0);
        for (const chain of this.chains.chainsFor(asset)) {
          const adapter = this.chains.get(chain);
          hot[chain] = adapter.net ? await adapter.getBalance(await adapter.derive('hot', 0), asset) : '0';
          onChain = onChain.plus(hot[chain]);
        }
        const unswept = await this.prisma.deposit.aggregate({ _sum: { amount: true }, where: { asset, status: 'CREDITED' } });
        const inFlight = await this.prisma.withdrawal.aggregate({ _sum: { amount: true }, where: { asset, status: { in: ['GAS_FUNDED', 'BROADCAST'] } } });
        const u = D(unswept._sum.amount?.toString() ?? 0);
        const f = D(inFlight._sum.amount?.toString() ?? 0);
        const covered = onChain.plus(u).plus(f).gte(liabilities.mul(1 - TOLERANCE));
        rows.push({ asset, liabilities: liabilities.toFixed(), hot, unswept: u.toFixed(), inFlight: f.toFixed(), covered });
      }
      const report: SolvencyReport = { at: Date.now(), ok: rows.every((r) => r.covered), rows };
      await this.redis.setJson(KEY, report, 3600);

      // Instant conversions move liabilities between assets without moving coin, so a shortfall in one
      // asset usually means "rebalance the treasury", not "funds are missing". It still must not be
      // ignored: on mainnet it pauses withdrawals until an operator has looked.
      if (!report.ok) {
        const short = rows.filter((r) => !r.covered).map((r) => r.asset).join(', ');
        this.log.error(`Shortfall in ${short}: user liabilities exceed on-chain holdings`);
        if (this.config.MODE === 'mainnet' && !(await this.settings.all()).withdrawals_paused) {
          await this.settings.set('withdrawals_paused', true, 'solvency-monitor');
          this.log.error('Withdrawals paused by the solvency monitor');
        }
      }
      return report;
    } catch (e) {
      const report: SolvencyReport = { at: Date.now(), ok: false, rows, error: (e as Error).message };
      await this.redis.setJson(KEY, report, 3600);
      this.log.warn(`Check failed: ${report.error}`);
      return report;
    }
  }
}
