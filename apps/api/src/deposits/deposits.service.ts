// Deposit watcher + sweeper (HALLEY-SPEC §6.3). Real networks only — mock mode has no chain to watch.
//
//   chain → DETECTED/CONFIRMED (adapter only reports confirmed events) → CREDITED (ledger) → SWEPT (hot wallet)
//
// Crediting is idempotent on (chain, txid, address, asset). While Halley itself is moving coin on a
// deposit address (gas top-up, sweep) the address is marked busy and skipped by the scanner, and
// balance-based scanners get their baseline corrected by exactly what we moved.
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CHAINS, D, MIN_DEPOSIT, ledgerAccount as acc, neg, pos, shortAddr, type ChainId, type CryptoSymbol } from '@halley/shared';
import { ActivityService } from '../accounts/activity.service';
import type { ChainAdapter, DepositEvent, KeyRef } from '../chains/chain-adapter';
import { ChainsService } from '../chains/chains.service';
import { SignerRefused } from '../chains/signer.client';
import { CONFIG, type Config } from '../config';
import { LockService } from '../infra/lock.service';
import { PrismaService } from '../infra/prisma.service';
import { RedisService } from '../infra/redis.service';
import { SettlementService } from '../jobs/settlement.service';
import { LedgerService } from '../ledger/ledger.service';
import { TelegramService } from '../telegram/telegram.service';

interface SweepState {
  stage: 'gas' | 'sweep' | 'reclaim';
  gasTxid?: string;
  gasAmount?: string;
  sweepTxid?: string;
  sweepAmount?: string;
  reclaimTxid?: string;
  reclaimAmount?: string;
}

class SweepTxFailed extends Error {}

const BUSY_TTL_S = 45 * 60;
const POLL_MS = 15_000;

@Injectable()
export class DepositsService implements OnModuleInit {
  private readonly log = new Logger('Deposits');

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly chains: ChainsService,
    private readonly ledger: LedgerService,
    private readonly activity: ActivityService,
    private readonly jobs: SettlementService,
    private readonly locks: LockService,
    private readonly telegram: TelegramService,
  ) {}

  async onModuleInit() {
    this.jobs.register('DEPOSIT_SCAN', () => this.scanAll());
    this.jobs.register('SWEEP', (id) => this.sweep(id));
    if (!this.config.isMock && this.config.RUN_WORKERS) await this.jobs.every('DEPOSIT_SCAN', this.config.DEPOSIT_SCAN_MS);
  }

  private busyKey = (address: string) => `busy:dep:${address}`;
  private cursorId = (chain: string, address: string) => `dep:${chain}:${address}`;

  // ------------------------------------------------------------------ scan + credit

  async scanAll(): Promise<void> {
    if (this.config.isMock) return;
    // One scan at a time, however many API/worker instances are running.
    await this.locks.tryWith('deposit-scan', 10 * 60_000, async () => {
      for (const adapter of this.chains.all()) {
        const hot = await adapter.derive('hot', 0).catch((e: Error) => (this.log.error(`Signer unavailable: ${e.message}`), null));
        if (!hot) return;
        const addresses = await this.prisma.depositAddress.findMany({ where: { chain: adapter.chain }, include: { account: { select: { userId: true, name: true } } } });
        for (const da of addresses) {
          if (await this.redis.client.exists(this.busyKey(da.address))) continue;
          try {
            const cursorId = this.cursorId(adapter.chain, da.address);
            const cursor = (await this.prisma.scanCursor.findUnique({ where: { id: cursorId } }))?.value ?? null;
            const { events, cursor: next } = await adapter.scanDeposits(da.address, cursor, hot);
            for (const ev of events) await this.credit(adapter, da, ev);
            if (next !== cursor) await this.prisma.scanCursor.upsert({ where: { id: cursorId }, create: { id: cursorId, value: next }, update: { value: next } });
          } catch (e) {
            this.log.warn(`Scan ${adapter.chain}:${shortAddr(da.address)} failed: ${(e as Error).message}`);
          }
        }
      }
    });
  }

  private async credit(
    adapter: ChainAdapter,
    da: { id: string; accountId: string; address: string; account: { userId: string; name: string } },
    ev: DepositEvent,
  ) {
    const chain = adapter.chain;
    const c = CHAINS[chain];
    try {
      const activityId = await this.prisma.$transaction(async (tx) => {
        const dep = await tx.deposit.create({
          data: { accountId: da.accountId, asset: ev.asset, chain, address: da.address, txid: ev.txid, amount: ev.amount, fromAddress: ev.fromAddress, status: 'CREDITED', creditedAt: new Date() },
        });
        await this.ledger.post({
          type: 'DEPOSIT', actor: 'worker:deposits', refId: dep.id, idempotencyKey: `deposit:${chain}:${ev.txid}:${da.address}:${ev.asset}`,
          postings: [
            { account: acc.user(da.accountId, ev.asset), amount: pos(ev.amount) },
            { account: acc.custodyHot(chain, ev.asset), amount: neg(ev.amount) },
          ],
        }, tx);
        const item = await this.activity.add(tx, {
          accountId: da.accountId, type: 'DEPOSIT', status: 'DONE', direction: 1, asset: ev.asset, amount: ev.amount, refId: dep.id,
          title: `Received ${ev.asset}`, sub: `${c.name}${ev.fromAddress ? ` · from ${shortAddr(ev.fromAddress)}` : ''}`,
          detail: {
            accountName: da.account.name, chain, toAddress: da.address, fromAddress: ev.fromAddress,
            ...(ev.hasTx ? { txid: ev.txid, explorerUrl: adapter.explorerTx(ev.txid), explorerName: adapter.net?.explorerName } : {}),
          },
        });
        await tx.deposit.update({ where: { id: dep.id }, data: { activityId: item.id } });
        return item.id;
      });
      this.log.log(`Credited ${ev.amount} ${ev.asset} on ${chain} to account ${da.accountId}`);
      this.activity.notify(da.account.userId, da.accountId, activityId);
      const owner = await this.prisma.user.findUnique({ where: { id: da.account.userId }, select: { telegramChatId: true } });
      if (owner?.telegramChatId) {
        await this.telegram
          .send(owner.telegramChatId, `Halley: received ${ev.amount} ${ev.asset} on ${chain}.`)
          .catch(() => undefined);
      }
      await this.jobs.schedule('SWEEP', `${da.id}:${ev.asset}`, 5000);
    } catch (e) {
      // Unique (chain, txid, address, asset): this event was already credited by an earlier scan.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return;
      throw e;
    }
  }

  // ------------------------------------------------------------------ sweep

  async sweep(id: string): Promise<void | { againInMs: number }> {
    const [depositAddressId, asset] = id.split(':') as [string, CryptoSymbol];
    const da = await this.prisma.depositAddress.findUnique({ where: { id: depositAddressId } });
    if (!da) return;
    const out = await this.locks.tryWith(`sweep:${da.address}`, 120_000, () => this.sweepStep(da, asset));
    return out === null ? { againInMs: 5000 } : out;
  }

  private async sweepStep(da: { id: string; chain: string; address: string; hdIndex: number }, asset: CryptoSymbol): Promise<void | { againInMs: number }> {
    const chain = da.chain as ChainId;
    const adapter = this.chains.get(chain);
    if (!adapter.net) return;
    const native = adapter.net.native.symbol;
    const stateKey = `sweepstate:${da.address}:${asset}`;
    const state = await this.redis.getJson<SweepState>(stateKey);
    const from: KeyRef = { role: 'deposit', index: da.hdIndex, address: da.address };
    const hot: KeyRef = { role: 'hot', index: 0, address: await adapter.derive('hot', 0) };
    const ref = `sweep:${da.id}`;
    const save = (s: SweepState) => this.redis.setJson(stateKey, s, 7 * 86_400);
    const markBusy = () => this.redis.client.set(this.busyKey(da.address), '1', 'EX', BUSY_TTL_S);

    const finish = async (deltas: Partial<Record<CryptoSymbol, string>>) => {
      if (adapter.adjustCursor && Object.keys(deltas).length) {
        const cursorId = this.cursorId(chain, da.address);
        const cur = (await this.prisma.scanCursor.findUnique({ where: { id: cursorId } }))?.value ?? null;
        const next = adapter.adjustCursor(cur, deltas);
        await this.prisma.scanCursor.upsert({ where: { id: cursorId }, create: { id: cursorId, value: next }, update: { value: next } });
      }
      await this.redis.client.del(stateKey, this.busyKey(da.address));
    };
    const waitFor = async (txid: string) => {
      const s = await adapter.txStatus(txid);
      if (s === 'failed') throw new SweepTxFailed(`sweep transaction ${txid} failed on-chain`);
      return s === 'confirmed';
    };

    try {
      if (!state) {
        const balance = D(await adapter.getBalance(da.address, asset));
        if (balance.lt(MIN_DEPOSIT[asset])) return; // nothing worth moving (already swept, or dust)
        await markBusy();

        if (asset === native) {
          const tx = await adapter.prepareReclaim(from, hot, ref);
          if (!tx) return void (await finish({}));
          const amount = balance.toFixed(); // exact figure is reconciled from the receipt below
          await save({ stage: 'sweep', sweepTxid: tx.txid, sweepAmount: amount });
          await tx.broadcast();
          return { againInMs: POLL_MS };
        }

        const gasNeeded = D(await adapter.gasFor(asset));
        const gasHeld = D(await adapter.getBalance(da.address, native));
        if (gasHeld.lt(gasNeeded)) {
          const topUp = gasNeeded.minus(gasHeld).toFixed();
          const sent = await this.locks.tryWith(`hot:${chain}`, 90_000, async () => {
            const tx = await adapter.prepareTransfer({ from: hot, to: { kind: 'own', ...from }, asset: native, amount: topUp, ref });
            await save({ stage: 'gas', gasTxid: tx.txid, gasAmount: topUp });
            await tx.broadcast();
            return true;
          });
          return { againInMs: sent ? POLL_MS : 3000 };
        }
        await save({ stage: 'gas' });
        return { againInMs: 1 };
      }

      await markBusy();

      if (state.stage === 'gas') {
        if (state.gasTxid && !(await waitFor(state.gasTxid))) return { againInMs: POLL_MS };
        const amount = await adapter.getBalance(da.address, asset);
        if (D(amount).lte(0)) return void (await finish(state.gasAmount ? { [native]: state.gasAmount } : {}));
        const tx = await adapter.prepareTransfer({ from, to: { kind: 'own', ...hot }, asset, amount, ref });
        await save({ ...state, stage: 'sweep', sweepTxid: tx.txid, sweepAmount: amount });
        await tx.broadcast();
        return { againInMs: POLL_MS };
      }

      if (state.stage === 'sweep') {
        if (!(await waitFor(state.sweepTxid!))) return { againInMs: POLL_MS };
        await this.prisma.deposit.updateMany({ where: { address: da.address, asset, status: 'CREDITED' }, data: { status: 'SWEPT', sweepTxid: state.sweepTxid } });
        this.log.log(`Swept ${asset} from ${shortAddr(da.address)} to the ${chain} hot wallet`);

        if (asset === native) {
          // prepareReclaim moved everything but the fee: the address is empty now.
          return void (await finish({ [native]: neg(state.sweepAmount!) }));
        }
        const fee = adapter.txFee ? await adapter.txFee(state.sweepTxid!) : '0';
        const deltas = { [asset]: neg(state.sweepAmount!), [native]: D(state.gasAmount ?? 0).minus(fee).toFixed() } as Partial<Record<CryptoSymbol, string>>;
        // Leftover gas goes back to the hot wallet when it is worth a transaction.
        const reclaim = await adapter.prepareReclaim(from, hot, ref).catch(() => null);
        if (!reclaim) return void (await finish(deltas));
        const held = await adapter.getBalance(da.address, native);
        await save({ ...state, stage: 'reclaim', reclaimTxid: reclaim.txid, reclaimAmount: held });
        // Fold what is known so far in now; the reclaim leg is folded in when it confirms.
        if (adapter.adjustCursor) {
          const cursorId = this.cursorId(chain, da.address);
          const cur = (await this.prisma.scanCursor.findUnique({ where: { id: cursorId } }))?.value ?? null;
          await this.prisma.scanCursor.upsert({ where: { id: cursorId }, create: { id: cursorId, value: adapter.adjustCursor(cur, deltas) }, update: { value: adapter.adjustCursor(cur, deltas) } });
        }
        await reclaim.broadcast();
        return { againInMs: POLL_MS };
      }

      // reclaim
      if (!(await waitFor(state.reclaimTxid!))) return { againInMs: POLL_MS };
      return void (await finish({ [native]: neg(state.reclaimAmount!) }));
    } catch (e) {
      // Neither is worth retrying blindly. The user was already credited; the coin simply stays on the
      // deposit address (still ours) until the next deposit triggers another sweep or an operator steps in.
      if (e instanceof SignerRefused || e instanceof SweepTxFailed) {
        this.log.error(`Sweep of ${asset} from ${da.address} stopped: ${e instanceof SignerRefused ? `signer refused (${e.code})` : e.message}`);
        // A gas top-up that did land is ours, not a deposit: keep it out of the balance baseline.
        return void (await finish(state?.gasAmount && state.stage !== 'gas' ? { [native]: state.gasAmount } : {}));
      }
      throw e;
    }
  }
}
