// On-chain sends (HALLEY-SPEC §5.6, §6.4).
//
//   REQUESTED ─(auto ≤ threshold | admin)→ APPROVED → GAS_FUNDED → BROADCAST → CONFIRMED
//        └─(admin rejects)→ REFUNDED                    └────────────┴→ FAILED → REFUNDED
//
// Funds are reserved in the ledger at REQUESTED. Every transfer leaves from a one-time address
// (§3.5): the hot wallet funds it, it pays the recipient, and leftover gas is swept back.
// One code path serves mock, testnet and mainnet — only the ChainAdapter differs.
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma, type Account, type Withdrawal } from '@prisma/client';
import {
  CHAINS, D, MIN_WITHDRAWAL, getAsset, isCrypto, ledgerAccount as acc, neg, pos, shortAddr, toWire,
  type ActivityDetail, type ChainId, type CryptoSymbol, type OutboundPreview, type WithdrawalResult,
} from '@halley/shared';
import { AccountsService } from '../accounts/accounts.service';
import { ActivityService } from '../accounts/activity.service';
import type { KeyRef, PreparedTx } from '../chains/chain-adapter';
import { ChainsService } from '../chains/chains.service';
import { HdService } from '../chains/hd.service';
import { SignerRefused } from '../chains/signer.client';
import { fail } from '../common/api-exception';
import { CONFIG, type Config } from '../config';
import { EventsService } from '../infra/events.service';
import { LockService } from '../infra/lock.service';
import { PrismaService } from '../infra/prisma.service';
import { SettlementService } from '../jobs/settlement.service';
import { LedgerService, type Tx } from '../ledger/ledger.service';
import { PricingService } from '../pricing/pricing.service';
import { SettingsService } from '../settings/settings.service';

export interface WithdrawalBody {
  accountId: string;
  asset: string;
  chain: string;
  toAddress: string;
  amount: string;
}

const RESERVATION_MS = 10 * 60_000;
/** How long an unconfirmed transaction of ours may stay invisible before it is rebuilt (it can no longer land by then). */
const REDO_AFTER_MS: Record<ChainId, number> = { tron: 70 * 60_000, sol: 5 * 60_000, bnb: 10 * 60_000 };

@Injectable()
export class WithdrawalsService implements OnModuleInit {
  private readonly log = new Logger('Withdrawals');
  private readonly pollMs: number;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly ledger: LedgerService,
    private readonly chains: ChainsService,
    private readonly hd: HdService,
    private readonly activity: ActivityService,
    private readonly jobs: SettlementService,
    private readonly events: EventsService,
    private readonly locks: LockService,
    private readonly pricing: PricingService,
    private readonly settings: SettingsService,
  ) {
    this.pollMs = config.isMock ? 250 : 10_000;
  }

  onModuleInit() {
    this.jobs.register('WITHDRAWAL', (id) => this.process(id));
  }

  // ------------------------------------------------------------------ request

  private validate(body: WithdrawalBody) {
    const asset = String(body.asset ?? '').toUpperCase();
    const chain = String(body.chain ?? '') as ChainId;
    if (this.config.vitaEnabled && asset === 'USDT' && chain !== 'tron') {
      return fail('UNSUPPORTED_CHAIN', 'USDT se retira solo por TRC20 (Vita Orchestrator).', 'chain');
    }
    if (!isCrypto(asset) || !(chain in CHAINS) || !this.chains.chainsFor(asset).includes(chain)) {
      return fail('UNSUPPORTED_CHAIN', `${asset} isn’t available on that network`, 'chain');
    }
    const toAddress = String(body.toAddress ?? '').trim();
    if (!this.chains.get(chain).validateAddress(toAddress)) {
      return fail('INVALID_ADDRESS', `That doesn’t look like a ${CHAINS[chain].name} address`, 'toAddress');
    }
    if (!/^\d+(\.\d+)?$/.test(String(body.amount ?? ''))) return fail('INVALID_AMOUNT', 'Enter an amount', 'amount');
    const amount = toWire(body.amount, getAsset(asset).decimals);
    if (D(amount).lte(0)) return fail('INVALID_AMOUNT', 'Enter an amount', 'amount');
    if (!this.config.isMock && D(amount).lt(MIN_WITHDRAWAL[asset])) {
      return fail('BELOW_MINIMUM', `The minimum is ${MIN_WITHDRAWAL[asset]} ${asset}`, 'amount');
    }
    return { asset: asset as CryptoSymbol, chain, toAddress, amount };
  }

  /**
   * Hand the caller an UNUSED outbound address and hold it for them, so the address on the Confirm
   * screen is the address the transfer leaves from. SKIP LOCKED keeps concurrent users off the same row.
   */
  private async reserveOutbound(tx: Tx, chain: ChainId, userId: string, fresh?: { hdIndex: number; address: string }) {
    const stale = new Date(Date.now() - RESERVATION_MS);
    const mine = await tx.outboundAddress.findFirst({ where: { chain, status: 'UNUSED', reservedBy: userId, reservedAt: { gt: stale } } });
    if (mine) return mine;
    const free = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT "id" FROM "OutboundAddress"
                 WHERE "chain" = ${chain} AND "status" = 'UNUSED'::"OutboundStatus" AND ("reservedAt" IS NULL OR "reservedAt" < ${stale})
                 ORDER BY "hdIndex" LIMIT 1 FOR UPDATE SKIP LOCKED`,
    );
    if (free[0]) return tx.outboundAddress.update({ where: { id: free[0].id }, data: { reservedBy: userId, reservedAt: new Date() } });
    if (!fresh) return null;
    return tx.outboundAddress.create({ data: { chain, ...fresh, reservedBy: userId, reservedAt: new Date() } });
  }

  /** Deriving talks to the signer, so it happens outside the database transaction. */
  private async outboundFor(chain: ChainId, userId: string) {
    const reused = await this.prisma.$transaction((tx) => this.reserveOutbound(tx, chain, userId));
    if (reused) return reused;
    for (let attempt = 0; ; attempt++) {
      const hdIndex = await this.hd.next(chain, 'outbound');
      const address = await this.chains.get(chain).derive('outbound', hdIndex);
      try {
        return (await this.prisma.$transaction((tx) => this.reserveOutbound(tx, chain, userId, { hdIndex, address })))!;
      } catch (e) {
        // Index already taken (a database that predates the counter): skip it and take the next one.
        const taken = e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
        if (!taken || attempt >= 200) throw e;
      }
    }
  }

  async preview(userId: string, body: WithdrawalBody): Promise<OutboundPreview> {
    await this.accounts.owned(userId, body.accountId);
    const v = this.validate(body);
    const out = await this.outboundFor(v.chain, userId);
    return { fromAddress: out.address, etaText: this.chains.get(v.chain).etaText() };
  }

  /** Rolling 24 h limit by KYC tier (§6.9). Counts everything that was not refunded. */
  private async checkLimits(userId: string, amountUsd: number) {
    const s = await this.settings.all();
    if (s.maintenance) fail('MAINTENANCE', 'Halley is under maintenance — try again soon', undefined, 503);
    if (s.withdrawals_paused) fail('WITHDRAWALS_PAUSED', 'Withdrawals are paused for a moment — try again soon', undefined, 503);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { kycTier: true } });
    const limit = s.daily_limit_usd[String(user.kycTier)] ?? s.daily_limit_usd['0'] ?? 0;
    const recent = await this.prisma.withdrawal.findMany({
      where: { account: { userId }, createdAt: { gt: new Date(Date.now() - 86_400_000) }, status: { notIn: ['REFUNDED', 'FAILED'] } },
      select: { asset: true, amount: true },
    });
    const spentUsd = recent.reduce((sum, w) => sum + Number(w.amount) * this.pricing.price(w.asset as CryptoSymbol), 0);
    if (spentUsd + amountUsd > limit) fail('LIMIT_EXCEEDED', `That would pass your 24-hour limit of $${limit.toLocaleString('en-US')}`, 'amount');
    return { needsApproval: amountUsd > s.auto_approve_usd };
  }

  async create(userId: string, body: WithdrawalBody, idempotencyKey?: string): Promise<WithdrawalResult> {
    const account: Account = await this.accounts.owned(userId, body.accountId);
    const v = this.validate(body);
    const amountUsd = Number(v.amount) * this.pricing.price(v.asset);
    const { needsApproval } = await this.checkLimits(userId, amountUsd);
    const adapter = this.chains.get(v.chain);
    const c = CHAINS[v.chain];
    const reserved = await this.outboundFor(v.chain, userId);

    const out = await this.prisma.$transaction(async (tx) => {
      // Re-claim inside the transaction: the row must still be ours and UNUSED.
      const claimed = await tx.outboundAddress.updateMany({ where: { id: reserved.id, status: 'UNUSED', reservedBy: userId }, data: { status: 'FUNDED', reservedBy: null, reservedAt: null } });
      if (claimed.count !== 1) return fail('TRY_AGAIN', 'That took too long — review the transfer again', undefined, 409);
      const w = await tx.withdrawal.create({
        data: {
          accountId: account.id, asset: v.asset, chain: v.chain, toAddress: v.toAddress, amount: v.amount, fromAddress: reserved.address,
          status: needsApproval ? 'REQUESTED' : 'APPROVED', riskScore: needsApproval ? 50 : 0, ...(needsApproval ? {} : { approvedBy: 'auto', decidedAt: new Date() }),
        },
      });
      await tx.outboundAddress.update({ where: { id: reserved.id }, data: { withdrawalId: w.id } });
      // USER −amount, PENDING_WITHDRAWAL +amount. Fails the whole unit if funds are short.
      await this.ledger.post({
        type: 'WITHDRAWAL_RESERVE', actor: `user:${userId}`, refId: w.id, idempotencyKey,
        postings: [
          { account: acc.user(account.id, v.asset), amount: neg(v.amount) },
          { account: acc.pendingWithdrawal(v.asset), amount: pos(v.amount) },
        ],
      }, tx);
      const item = await this.activity.add(tx, {
        accountId: account.id, type: 'WITHDRAWAL', status: 'PENDING', direction: -1, asset: v.asset, amount: v.amount, refId: w.id,
        title: `Sent ${v.asset}`, sub: `${c.name} · to ${shortAddr(v.toAddress)}`,
        detail: { accountName: account.name, chain: v.chain, toAddress: v.toAddress, fromAddress: reserved.address, fromIsOneTime: true },
      });
      await tx.withdrawal.update({ where: { id: w.id }, data: { activityId: item.id } });
      if (needsApproval) {
        await tx.riskFlag.create({ data: { userId, refType: 'WITHDRAWAL', refId: w.id, rule: 'OVER_AUTO_APPROVE', score: 50, status: 'OPEN' } });
      }
      return { id: w.id, activityId: item.id };
    }, { timeout: 15_000 });

    if (!needsApproval) await this.jobs.schedule('WITHDRAWAL', out.id);
    this.activity.notify(userId, account.id, out.activityId);
    return {
      id: out.id, status: needsApproval ? 'REQUESTED' : 'APPROVED', fromAddress: reserved.address, activityId: out.activityId,
      etaText: needsApproval ? 'after a quick review' : adapter.etaText(),
    };
  }

  // ------------------------------------------------------------------ admin decisions

  async approve(id: string, adminId: string) {
    const r = await this.prisma.withdrawal.updateMany({ where: { id, status: 'REQUESTED' }, data: { status: 'APPROVED', approvedBy: adminId, decidedAt: new Date() } });
    if (r.count !== 1) fail('NOT_PENDING', 'That withdrawal is no longer waiting for approval', undefined, 409);
    await this.prisma.riskFlag.updateMany({ where: { refType: 'WITHDRAWAL', refId: id, status: 'OPEN' }, data: { status: 'CLEARED' } });
    await this.jobs.schedule('WITHDRAWAL', id);
  }

  async reject(id: string, adminId: string, reason: string) {
    const r = await this.prisma.withdrawal.updateMany({ where: { id, status: 'REQUESTED' }, data: { status: 'FAILED', rejectedBy: adminId, decidedAt: new Date(), error: `Rejected: ${reason}`.slice(0, 300) } });
    if (r.count !== 1) fail('NOT_PENDING', 'That withdrawal is no longer waiting for approval', undefined, 409);
    await this.prisma.riskFlag.updateMany({ where: { refType: 'WITHDRAWAL', refId: id, status: 'OPEN' }, data: { status: 'CONFIRMED' } });
    await this.refund(id);
  }

  // ------------------------------------------------------------------ state machine

  private refs(w: Withdrawal, outbound: { hdIndex: number }, hotAddress: string) {
    const hot: KeyRef = { role: 'hot', index: 0, address: hotAddress };
    const out: KeyRef = { role: 'outbound', index: outbound.hdIndex, address: w.fromAddress! };
    return { hot, out };
  }

  /** Persist the txid first, broadcast second: a crash in between can never pay twice. */
  private async send(id: string, field: 'fundTxid' | 'gasTxid' | 'txid', prepared: PreparedTx) {
    await this.prisma.withdrawal.update({ where: { id }, data: { [field]: prepared.txid } });
    await prepared.broadcast();
  }

  /** Status only ever moves forward from the state this step saw — a concurrent refund or rejection wins cleanly. */
  private async advance(id: string, from: Withdrawal['status'], data: Prisma.WithdrawalUpdateManyMutationInput): Promise<boolean> {
    return (await this.prisma.withdrawal.updateMany({ where: { id, status: from }, data })).count === 1;
  }

  async process(id: string): Promise<void | { againInMs: number }> {
    const out = await this.locks.tryWith(`wd:${id}`, 120_000, () => this.step(id));
    return out === null ? { againInMs: 2000 } : out;
  }

  private async step(id: string): Promise<void | { againInMs: number }> {
    const w = await this.prisma.withdrawal.findUnique({ where: { id } });
    if (!w || !['APPROVED', 'GAS_FUNDED', 'BROADCAST'].includes(w.status)) return;
    const chain = w.chain as ChainId;
    const adapter = this.chains.get(chain);
    const outbound = await this.prisma.outboundAddress.findUniqueOrThrow({ where: { withdrawalId: id } });
    const asset = w.asset as CryptoSymbol;
    const amount = w.amount.toFixed();
    const native = adapter.net ? asset === adapter.net.native.symbol : false;
    const stale = Date.now() - w.updatedAt.getTime() > REDO_AFTER_MS[chain];

    try {
      const { hot, out } = this.refs(w, outbound, await adapter.derive('hot', 0));

      if (w.status === 'APPROVED') {
        if (w.fundTxid && !stale) return { againInMs: this.pollMs }; // crashed after persisting: wait for it, or for it to expire
        // Only one job at a time may spend from the hot wallet (EVM nonces, and an honest balance check).
        const funded = await this.locks.tryWith(`hot:${chain}`, 90_000, async () => {
          const gas = await adapter.gasFor(asset, w.toAddress);
          const need = native ? D(amount).plus(gas).toFixed() : amount;
          if (D(await adapter.getBalance(hot.address, asset)).lt(need) && adapter.net) {
            this.log.error(`Hot wallet ${chain} is short of ${asset}: needs ${need}. Top it up — withdrawal ${id} is waiting.`);
            return false;
          }
          if (native || adapter.fundsGasInline) {
            await this.send(id, 'fundTxid', await adapter.prepareTransfer({ from: hot, to: { kind: 'own', ...out }, asset, amount: need, ref: id, gasTopUp: native ? undefined : gas }));
          } else {
            await this.send(id, 'gasTxid', await adapter.prepareTransfer({ from: hot, to: { kind: 'own', ...out }, asset: adapter.net!.native.symbol, amount: gas, ref: id }));
            await this.send(id, 'fundTxid', await adapter.prepareTransfer({ from: hot, to: { kind: 'own', ...out }, asset, amount, ref: id }));
          }
          return true;
        });
        if (!funded) return { againInMs: funded === null ? 3000 : 60_000 };
        if (!(await this.advance(id, 'APPROVED', { status: 'GAS_FUNDED' }))) return;
        return { againInMs: this.pollMs };
      }

      if (w.status === 'GAS_FUNDED') {
        for (const txid of [w.gasTxid, w.fundTxid]) {
          if (!txid) continue;
          const s = await adapter.txStatus(txid);
          if (s === 'failed') return await this.failed(w, 'Funding the one-time address failed on-chain');
          if (s === 'pending') {
            if (stale) await this.advance(id, 'GAS_FUNDED', { status: 'APPROVED' }); // rebuild the funding leg
            return { againInMs: this.pollMs };
          }
        }
        const prepared = await adapter.prepareTransfer({ from: out, to: { kind: 'external', address: w.toAddress }, asset, amount, ref: id });
        if (!(await this.advance(id, 'GAS_FUNDED', { status: 'BROADCAST', txid: prepared.txid }))) return;
        if (w.activityId) await this.patchActivity(w.activityId, { txid: prepared.txid, explorerUrl: adapter.explorerTx(prepared.txid), explorerName: adapter.net?.explorerName ?? CHAINS[chain].explorerName });
        await prepared.broadcast();
        const owner = await this.prisma.account.findUniqueOrThrow({ where: { id: w.accountId }, select: { userId: true } });
        this.events.toUser(owner.userId, { type: 'withdrawal.status', id, status: 'BROADCAST' });
        return { againInMs: this.pollMs };
      }

      // BROADCAST
      const s = await adapter.txStatus(w.txid!);
      if (s === 'failed') return await this.failed(w, 'The transfer failed on-chain');
      if (s === 'pending') {
        if (stale) await this.advance(id, 'BROADCAST', { status: 'GAS_FUNDED' }); // it expired unseen: send again
        return { againInMs: this.pollMs };
      }
      await this.settle(id);
      // Best effort: leftover gas on the one-time address goes back to the hot wallet.
      const reclaim = await adapter.prepareReclaim(out, hot, id).catch(() => null);
      await reclaim?.broadcast().catch((e: Error) => this.log.warn(`Reclaim for ${id} failed: ${e.message}`));
    } catch (e) {
      // The signer said no: that is a policy decision, not a glitch. Do not retry into it.
      if (e instanceof SignerRefused) return this.failed(w, `Signer refused: ${e.code}`);
      throw e;
    }
  }

  private async patchActivity(activityId: string, patch: Partial<ActivityDetail>) {
    const row = await this.prisma.activity.findUnique({ where: { id: activityId } });
    if (row) await this.prisma.activity.update({ where: { id: activityId }, data: { detail: { ...(row.detail as object), ...patch } as Prisma.InputJsonValue } });
  }

  /** Give the user their money back first; stranded on-chain funds are an operator problem, flagged for the console. */
  private async failed(w: Withdrawal, reason: string) {
    this.log.error(`Withdrawal ${w.id} failed: ${reason}`);
    if (!(await this.advance(w.id, w.status, { status: 'FAILED', error: reason.slice(0, 300) }))) return;
    const owner = await this.prisma.account.findUniqueOrThrow({ where: { id: w.accountId }, select: { userId: true } });
    if (w.fundTxid) {
      await this.prisma.riskFlag.create({
        data: { userId: owner.userId, refType: 'WITHDRAWAL', refId: w.id, rule: 'FUNDS_ON_ONE_TIME_ADDRESS', score: 80, status: 'OPEN', note: `${w.amount.toFixed()} ${w.asset} may be sitting on ${w.fromAddress}` },
      });
    }
    await this.refund(w.id);
  }

  /** BROADCAST → CONFIRMED: release the reservation against custody and retire the address. Safe to retry. */
  async settle(id: string) {
    const done = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.withdrawal.updateMany({ where: { id, status: 'BROADCAST' }, data: { status: 'CONFIRMED' } });
      if (claimed.count !== 1) return null;
      const w = await tx.withdrawal.findUniqueOrThrow({ where: { id }, include: { account: true } });
      const amount = w.amount.toFixed();
      await this.ledger.post({
        type: 'WITHDRAWAL_SETTLE', actor: 'worker:withdrawals', refId: w.id, idempotencyKey: `settle:${w.id}`,
        postings: [
          { account: acc.pendingWithdrawal(w.asset), amount: neg(amount) },
          { account: acc.custodyHot(w.chain, w.asset), amount: pos(amount) },
        ],
      }, tx);
      await tx.outboundAddress.updateMany({ where: { withdrawalId: w.id }, data: { status: 'SPENT' } });
      if (w.activityId) await this.activity.setStatus(tx, w.activityId, 'DONE');
      return w;
    });
    if (!done) return;
    this.events.toUser(done.account.userId, { type: 'withdrawal.status', id, status: 'CONFIRMED' });
    this.activity.notify(done.account.userId, done.accountId);
  }

  /** → REFUNDED: PENDING_WITHDRAWAL → USER. The one-time address stays burned. Safe to retry. */
  async refund(id: string) {
    const done = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.withdrawal.updateMany({ where: { id, status: { in: ['REQUESTED', 'APPROVED', 'GAS_FUNDED', 'BROADCAST', 'FAILED'] } }, data: { status: 'REFUNDED' } });
      if (claimed.count !== 1) return null;
      const w = await tx.withdrawal.findUniqueOrThrow({ where: { id }, include: { account: true } });
      const amount = w.amount.toFixed();
      await this.ledger.post({
        type: 'WITHDRAWAL_REFUND', actor: 'worker:withdrawals', refId: w.id, idempotencyKey: `refund:${w.id}`,
        postings: [
          { account: acc.pendingWithdrawal(w.asset), amount: neg(amount) },
          { account: acc.user(w.accountId, w.asset), amount: pos(amount) },
        ],
      }, tx);
      await tx.outboundAddress.updateMany({ where: { withdrawalId: w.id }, data: { status: 'SPENT' } });
      if (w.activityId) await this.activity.setStatus(tx, w.activityId, 'FAILED');
      return w;
    });
    if (!done) return;
    this.events.toUser(done.account.userId, { type: 'withdrawal.status', id, status: 'REFUNDED' });
    this.activity.notify(done.account.userId, done.accountId);
  }
}
