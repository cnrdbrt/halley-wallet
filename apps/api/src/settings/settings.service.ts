// Operator-tunable switches and limits, stored in the Setting table and edited from the admin console.
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { CONFIG, type Config } from '../config';
import { PrismaService } from '../infra/prisma.service';

export interface Settings {
  withdrawals_paused: boolean;
  maintenance: boolean;
  /** Withdrawals worth more than this many USD wait for an admin. */
  auto_approve_usd: number;
  /** Rolling 24 h withdrawal limit per user, in USD, by KYC tier. */
  daily_limit_usd: Record<string, number>;
}

const DEFAULTS = (c: Config): Settings => ({
  withdrawals_paused: false,
  maintenance: false,
  auto_approve_usd: c.AUTO_APPROVE_USD,
  // The demo is meant to be explored freely; real networks start strict and are tuned from the console.
  daily_limit_usd: c.isMock ? { '0': 1_000_000, '1': 1_000_000, '2': 1_000_000 } : { '0': 1000, '1': 10_000, '2': 50_000 },
});

@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly log = new Logger('Settings');
  private cache: { at: number; value: Settings } | null = null;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * A database belongs to exactly one MODE. Mock databases hold play money (demo balances, MockRail
   * deposits); pointing a real-chain API at one would make that money withdrawable. Refuse to boot.
   */
  async onModuleInit() {
    const row = await this.prisma.setting.findUnique({ where: { key: 'network_mode' } });
    if (!row) {
      await this.prisma.setting.create({ data: { key: 'network_mode', value: this.config.MODE, updatedBy: 'boot' } });
      this.log.log(`Database initialised for MODE=${this.config.MODE}`);
    } else if (row.value !== this.config.MODE) {
      throw new Error(`This database was initialised for MODE=${String(row.value)} but the API is running MODE=${this.config.MODE}. Use a separate DATABASE_URL per mode.`);
    }
  }

  async all(): Promise<Settings> {
    if (this.cache && Date.now() - this.cache.at < 5000) return this.cache.value;
    const rows = await this.prisma.setting.findMany();
    const value = { ...DEFAULTS(this.config) } as Settings & Record<string, unknown>;
    for (const r of rows) if (r.key in value) value[r.key] = r.value;
    this.cache = { at: Date.now(), value };
    return value;
  }

  async set<K extends keyof Settings>(key: K, value: Settings[K], updatedBy: string) {
    await this.prisma.setting.upsert({
      where: { key }, create: { key, value: value as Prisma.InputJsonValue, updatedBy }, update: { value: value as Prisma.InputJsonValue, updatedBy },
    });
    this.cache = null;
  }
}
