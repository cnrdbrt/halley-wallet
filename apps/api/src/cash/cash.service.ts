// Cash rails (HALLEY-SPEC §5.7, §10). MODE=mock uses MockRail: declared deposits and payouts
// settle on their own after MOCK_FIAT_MS. Real PSP adapters implement FiatRail in M3.
import { createHash } from 'node:crypto';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  D, RAILS, beneficiaryDetails, beneficiaryShort, fmt, getFiat, isFiat, ledgerAccount as acc, neg, pos, toWire,
  type Beneficiary, type BeneficiaryDetails, type CashInstructions, type FiatCode, type FiatTransferResult, type RailId,
} from '@halley/shared';
import { AccountsService } from '../accounts/accounts.service';
import { ActivityService } from '../accounts/activity.service';
import { fail } from '../common/api-exception';
import { CONFIG, type Config } from '../config';
import { EventsService } from '../infra/events.service';
import { PrismaService } from '../infra/prisma.service';
import { SettlementService } from '../jobs/settlement.service';
import { LedgerService } from '../ledger/ledger.service';

@Injectable()
export class CashService implements OnModuleInit {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly ledger: LedgerService,
    private readonly activity: ActivityService,
    private readonly settlement: SettlementService,
    private readonly events: EventsService,
  ) {}

  onModuleInit() {
    this.settlement.register('FIAT', (id) => this.settle(id));
  }

  private currency(v: unknown): FiatCode {
    const c = String(v ?? '').toUpperCase();
    return isFiat(c) ? c : fail('UNKNOWN_CURRENCY', 'Unknown currency', 'currency');
  }

  private amount(v: unknown, currency: FiatCode): string {
    if (!/^\d+(\.\d+)?$/.test(String(v ?? ''))) return fail('INVALID_AMOUNT', 'Enter an amount', 'amount');
    const amount = toWire(String(v), getFiat(currency).decimals);
    return D(amount).gt(0) ? amount : fail('INVALID_AMOUNT', 'Enter an amount', 'amount');
  }

  /** Stable per (account, currency): `HAL-{account}-{6 digits}` goes in the transfer concept/memo. */
  private reference(accountId: string, currency: FiatCode) {
    const digest = createHash('sha256').update(`${accountId}:${currency}`).digest();
    return `HAL-${accountId.slice(0, 4).toUpperCase()}-${String(digest.readUInt32BE(0) % 1_000_000).padStart(6, '0')}`;
  }

  async instructions(userId: string, q: { accountId: string; currency: string }): Promise<CashInstructions> {
    const account = await this.accounts.owned(userId, q.accountId);
    const currency = this.currency(q.currency);
    const row = await this.prisma.depositInstruction.findUnique({ where: { currency } });
    if (!row) return fail('RAIL_UNAVAILABLE', `${currency} deposits are unavailable right now`, undefined, 503);
    const rail = RAILS[currency];
    return {
      rail: rail.name, reference: this.reference(account.id, currency), timing: rail.depositTiming, minAmount: String(rail.minDeposit),
      fields: (row.details as [string, string][]).map(([label, value]) => ({ label, value })),
    };
  }

  /** The user says "I've made the transfer": a PENDING FiatTransfer waits for the PSP webhook to match it. */
  async deposit(userId: string, body: { accountId: string; currency: string; amount: string }): Promise<FiatTransferResult> {
    const account = await this.accounts.owned(userId, body.accountId);
    const currency = this.currency(body.currency);
    const amount = this.amount(body.amount, currency);
    const rail = RAILS[currency];
    if (D(amount).lt(rail.minDeposit)) {
      return fail('BELOW_MINIMUM', `Minimum deposit is ${getFiat(currency).sign}${fmt(rail.minDeposit, 0)}`, 'amount');
    }
    const reference = this.reference(account.id, currency);
    const out = await this.prisma.$transaction(async (tx) => {
      const t = await tx.fiatTransfer.create({
        data: { accountId: account.id, currency, direction: 'IN', rail: this.railId(currency), amount, reference, status: 'PENDING' },
      });
      const item = await this.activity.add(tx, {
        accountId: account.id, type: 'FIAT_IN', status: 'PENDING', direction: 1, asset: currency, amount, refId: t.id,
        title: `Deposit ${currency}`, sub: rail.name, detail: { accountName: account.name, method: rail.name, reference },
      });
      await tx.fiatTransfer.update({ where: { id: t.id }, data: { activityId: item.id } });
      return { id: t.id, activityId: item.id };
    });
    await this.settlement.schedule('FIAT', out.id, this.config.MOCK_FIAT_MS);
    this.activity.notify(userId, account.id, out.activityId);
    return { fiatTransferId: out.id, reference, status: 'PENDING', etaText: rail.depositTiming, activityId: out.activityId };
  }

  private railId(currency: FiatCode, details?: BeneficiaryDetails): RailId {
    return details?.rail ?? (currency === 'ARS' ? 'AR_TRANSFER' : currency === 'EUR' ? 'EU_SEPA' : 'US_ACH');
  }

  async beneficiaries(userId: string, currencyRaw: string): Promise<Beneficiary[]> {
    const currency = this.currency(currencyRaw);
    const rows = await this.prisma.beneficiary.findMany({ where: { userId, currency }, orderBy: { createdAt: 'desc' } });
    return rows.map((b) => ({
      id: b.id, currency, rail: b.rail as RailId, holderName: b.holderName, details: b.details as unknown as BeneficiaryDetails, verified: b.verified,
    }));
  }

  async addBeneficiary(userId: string, body: { currency: string; details: unknown }): Promise<Beneficiary> {
    const currency = this.currency(body.currency);
    const details = this.parseBeneficiary(currency, body.details);
    const b = await this.prisma.beneficiary.create({
      data: { userId, currency, rail: details.rail, holderName: details.holderName, details: details as unknown as Prisma.InputJsonValue },
    });
    return { id: b.id, currency, rail: details.rail, holderName: b.holderName, details, verified: false };
  }

  async removeBeneficiary(userId: string, id: string) {
    await this.prisma.beneficiary.deleteMany({ where: { id, userId } });
  }

  private parseBeneficiary(currency: FiatCode, raw: unknown): BeneficiaryDetails {
    const parsed = beneficiaryDetails.safeParse(raw);
    if (!parsed.success) return fail('INVALID_BENEFICIARY', 'Check the bank details', 'beneficiary');
    const expected = currency === 'ARS' ? ['AR_TRANSFER'] : currency === 'EUR' ? ['EU_SEPA'] : ['US_ACH', 'US_WIRE'];
    return expected.includes(parsed.data.rail) ? parsed.data : fail('INVALID_BENEFICIARY', `That account can’t receive ${currency}`, 'beneficiary');
  }

  async withdraw(
    userId: string,
    body: { accountId: string; currency: string; amount: string; beneficiaryId?: string; beneficiary?: unknown; save?: boolean },
    idempotencyKey?: string,
  ): Promise<FiatTransferResult> {
    const account = await this.accounts.owned(userId, body.accountId);
    const currency = this.currency(body.currency);
    const amount = this.amount(body.amount, currency);
    const rail = RAILS[currency];

    let details: BeneficiaryDetails;
    let beneficiaryId = body.beneficiaryId ?? null;
    if (beneficiaryId) {
      const saved = await this.prisma.beneficiary.findFirst({ where: { id: beneficiaryId, userId, currency } });
      if (!saved) return fail('NOT_FOUND', 'Saved account not found', 'beneficiaryId', 404);
      details = saved.details as unknown as BeneficiaryDetails;
    } else {
      details = this.parseBeneficiary(currency, body.beneficiary);
    }
    // TODO(M3): PSP holder-name lookup vs KYC name — mismatch blocks the payout (§10.1).

    const dest = beneficiaryShort(details);
    const reference = 'HAL-WDR-' + createHash('sha256').update(`${account.id}:${Date.now()}:${Math.random()}`).digest('hex').slice(0, 8).toUpperCase();
    const out = await this.prisma.$transaction(async (tx) => {
      if (body.save && !beneficiaryId) {
        const b = await tx.beneficiary.create({
          data: { userId, currency, rail: details.rail, holderName: details.holderName, details: details as unknown as Prisma.InputJsonValue },
        });
        beneficiaryId = b.id;
      }
      const t = await tx.fiatTransfer.create({
        data: {
          accountId: account.id, currency, direction: 'OUT', rail: details.rail, amount, reference, beneficiaryId,
          destination: details as unknown as Prisma.InputJsonValue, status: 'PENDING',
        },
      });
      await this.ledger.post({
        type: 'FIAT_OUT_RESERVE', actor: `user:${userId}`, refId: t.id, idempotencyKey,
        postings: [
          { account: acc.user(account.id, currency), amount: neg(amount) },
          { account: acc.pendingWithdrawal(currency), amount: pos(amount) },
        ],
      }, tx);
      // Activity rows only ever carry the masked destination.
      const item = await this.activity.add(tx, {
        accountId: account.id, type: 'FIAT_OUT', status: 'PENDING', direction: -1, asset: currency, amount, refId: t.id,
        title: `Withdraw ${currency}`, sub: `${rail.name} · ${dest}`,
        detail: { accountName: account.name, method: `${rail.name} → ${details.holderName} · ${dest}`, reference },
      });
      await tx.fiatTransfer.update({ where: { id: t.id }, data: { activityId: item.id } });
      return { id: t.id, activityId: item.id };
    }, { timeout: 15_000 });

    await this.settlement.schedule('FIAT', out.id, this.config.MOCK_FIAT_MS);
    this.activity.notify(userId, account.id, out.activityId);
    return { fiatTransferId: out.id, reference, status: 'PENDING', etaText: rail.withdrawTiming, activityId: out.activityId };
  }

  /** PENDING → SETTLED. IN: PSP → USER. OUT: PENDING_WITHDRAWAL → PSP. Safe to retry. */
  async settle(id: string) {
    const done = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.fiatTransfer.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'SETTLED' } });
      if (claimed.count !== 1) return null;
      const t = await tx.fiatTransfer.findUniqueOrThrow({ where: { id }, include: { account: true } });
      const amount = t.amount.toFixed();
      await this.ledger.post({
        type: t.direction === 'IN' ? 'FIAT_IN' : 'FIAT_OUT_SETTLE', actor: 'worker:rails', refId: t.id, idempotencyKey: `fiat-settle:${t.id}`,
        postings: t.direction === 'IN'
          ? [{ account: acc.psp(t.currency), amount: neg(amount) }, { account: acc.user(t.accountId, t.currency), amount: pos(amount) }]
          : [{ account: acc.pendingWithdrawal(t.currency), amount: neg(amount) }, { account: acc.psp(t.currency), amount: pos(amount) }],
      }, tx);
      if (t.activityId) await this.activity.setStatus(tx, t.activityId, 'DONE');
      return t;
    });
    if (!done) return;
    this.events.toUser(done.account.userId, { type: 'fiat.status', id, status: 'SETTLED' });
    this.activity.notify(done.account.userId, done.accountId);
  }
}
