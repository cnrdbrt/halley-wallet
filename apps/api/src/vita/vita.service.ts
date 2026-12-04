// ARS payins, the 50,000 ARS hold, and USDT TRC20 treasury swaps against Vita Orchestrator.
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { pickVitaWallet, vitaReadyToSwap, VITA_HOLD_ARS, VITA_MONTHLY_LIMIT_USD, VITA_USDT_NETWORK, type VitaCollectionWallet } from '@halley/shared';
import { fail } from '../common/api-exception';
import { CONFIG, type Config } from '../config';
import { SettlementService } from '../jobs/settlement.service';
import { VitaClient, VitaError, type VitaPayin, type VitaWallet } from './vita.client';

export type DepositGate = 'pending' | 'accredited' | 'failed';

@Injectable()
export class VitaService implements OnModuleInit {
  private readonly log = new Logger('Vita');
  private readonly client: VitaClient;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly jobs: SettlementService,
  ) {
    this.client = new VitaClient(config.VITA_BASE_URL);
  }

  get enabled() {
    return this.config.vitaEnabled;
  }

  onModuleInit() {
    if (!this.enabled) return;
    this.jobs.register('VITA_SWAP', async () => {
      const out = await this.settleReadyWallets();
      if (out.errors.length) throw new Error(out.errors.join('; '));
    });
    if (this.config.VITA_AUTO_SWAP) void this.jobs.every('VITA_SWAP', 60_000);
  }

  /** CVU preview: same rule the orchestrator uses when it creates the payin. */
  async previewWallet(): Promise<VitaWallet> {
    this.assertEnabled();
    let book;
    try {
      book = await this.client.wallets();
    } catch (e) {
      this.unavailable(e);
    }
    const picked = pickVitaWallet(book.wallets);
    if (!picked) return fail('RAIL_UNAVAILABLE', 'No hay una billetera Vita con cupo mensual disponible', undefined, 503);
    return picked;
  }

  async openPayin(input: { cuit: string; amountArs: number; reference: string }) {
    this.assertEnabled();
    try {
      return await this.client.createPayin({ cuit: input.cuit, amount_ars: input.amountArs, reference: input.reference });
    } catch (e) {
      this.unavailable(e);
    }
  }

  /** Pending until an operator (or the orchestrator) accredits the bank transfer. */
  async depositGate(payinId: string): Promise<DepositGate> {
    let rows: VitaPayin[];
    try {
      rows = (await this.client.payins()).payins;
    } catch (e) {
      this.unavailable(e);
    }
    const row = rows.find((p) => p.id === payinId);
    if (!row) return 'pending';
    if (row.status === 'accredited') return 'accredited';
    if (row.status === 'failed' || row.status === 'rejected' || row.status === 'returned' || row.status === 'cancelled') return 'failed';
    return 'pending';
  }

  async accredit(payinId: string) {
    this.assertEnabled();
    try {
      await this.client.accredit(payinId);
    } catch (e) {
      this.unavailable(e);
    }
    return { payinId, status: 'accredited' as const };
  }

  async swap(walletId: string) {
    this.assertEnabled();
    try {
      const result = await this.client.swap(walletId);
      return { walletId, result };
    } catch (e) {
      this.unavailable(e);
    }
  }

  /**
   * Convert every collection wallet that has reached 50,000 ARS. Vita sends the USDT
   * to the next external TRC20 address. A wallet under the hold is left alone.
   */
  async settleReadyWallets(): Promise<{ swapped: string[]; errors: string[] }> {
    if (!this.enabled || !this.config.VITA_AUTO_SWAP) return { swapped: [], errors: [] };
    let wallets: VitaCollectionWallet[];
    try {
      wallets = (await this.client.wallets()).wallets;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Vita no respondió';
      return { swapped: [], errors: [message] };
    }
    const swapped: string[] = [];
    const errors: string[] = [];
    for (const w of wallets) {
      if (!vitaReadyToSwap(w.ars_balance ?? 0)) continue;
      try {
        await this.client.swap(w.id);
        swapped.push(w.id);
        this.log.log(`Converted ${w.id} (${w.ars_balance} ARS) to USDT TRC20`);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (/below threshold/i.test(message)) continue;
        errors.push(`${w.id}: ${message}`);
        this.log.warn(`Swap ${w.id} failed: ${message}`);
      }
    }
    return { swapped, errors };
  }

  async adminSnapshot() {
    const base = {
      provider: 'vita' as const,
      holdArs: VITA_HOLD_ARS,
      monthlyLimitUsd: VITA_MONTHLY_LIMIT_USD,
      usdtNetwork: VITA_USDT_NETWORK,
      collectionWallets: 20,
      autoSwap: this.enabled && this.config.VITA_AUTO_SWAP,
    };
    if (!this.enabled) return { ...base, enabled: false as const };
    try {
      const [dashboard, book, payins, monthly] = await Promise.all([
        this.client.dashboard(),
        this.client.wallets(),
        this.client.payins(),
        this.client.monthly(),
      ]);
      const next = book.external.length ? book.external[book.rotation_index % book.external.length] : null;
      return {
        ...base,
        enabled: true as const,
        dashboard,
        wallets: book.wallets,
        external: book.external,
        rotationIndex: book.rotation_index,
        nextPayout: next,
        payins: payins.payins,
        monthly,
      };
    } catch (e) {
      return { ...base, enabled: true as const, error: e instanceof Error ? e.message : 'Vita no respondió' };
    }
  }

  private assertEnabled() {
    if (!this.enabled) fail('RAIL_UNAVAILABLE', 'Vita Orchestrator no está habilitado', undefined, 503);
  }

  private unavailable(e: unknown): never {
    if (e instanceof VitaError && e.status >= 400 && e.status < 500) {
      return fail('VITA_REJECTED', e.message, undefined, 400);
    }
    const message = e instanceof Error ? e.message : 'Vita no respondió';
    return fail('VITA_UNAVAILABLE', message, undefined, 503);
  }
}
