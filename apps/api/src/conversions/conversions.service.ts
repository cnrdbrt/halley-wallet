import { Injectable } from '@nestjs/common';
import { D, fmtAssetAmount, isFiat, ledgerAccount as acc, neg, pos } from '@halley/shared';
import { fail } from '../common/api-exception';
import { ActivityService } from '../accounts/activity.service';
import { LedgerService } from '../ledger/ledger.service';
import { PrismaService } from '../infra/prisma.service';
import { VitaService } from '../vita/vita.service';

/** Instant conversion at a locked quote — used by HTTP, MCP and the Telegram bot. */
@Injectable()
export class ConversionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly activity: ActivityService,
    private readonly vita: VitaService,
  ) {}

  async execute(userId: string, quoteId: string, idempotencyKey?: string) {
    const out = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.quote.updateMany({
        where: { id: quoteId, userId, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        const q = await tx.quote.findFirst({ where: { id: quoteId, userId } });
        if (!q) return fail('QUOTE_NOT_FOUND', 'That rate expired — try again');
        return fail(q.usedAt ? 'QUOTE_USED' : 'QUOTE_EXPIRED', q.usedAt ? 'That rate was already used' : 'That rate expired — try again');
      }
      const q = await tx.quote.findUniqueOrThrow({ where: { id: quoteId } });
      if (q.amountOut.lte(0)) return fail('AMOUNT_TOO_SMALL', 'That amount is too small to convert', 'amount');
      const account = await tx.account.findFirst({ where: { id: q.accountId, userId } });
      if (!account) return fail('NOT_FOUND', 'Account not found', undefined, 404);

      const amountIn = q.amountIn.toFixed();
      const amountOut = q.amountOut.toFixed();
      const revenue = q.spreadRevenue.toFixed();
      const conversion = await tx.conversion.create({
        data: {
          accountId: account.id, fromAsset: q.fromAsset, toAsset: q.toAsset, amountIn, amountOut, rate: q.rate, spreadBps: q.spreadBps, quoteId: q.id,
        },
      });
      await this.ledger.post({
        type: 'CONVERSION', actor: `user:${userId}`, refId: conversion.id, idempotencyKey,
        postings: [
          { account: acc.user(account.id, q.fromAsset), amount: neg(amountIn) },
          { account: acc.treasury(q.fromAsset), amount: pos(amountIn) },
          { account: acc.treasury(q.toAsset), amount: neg(D(amountOut).plus(revenue)) },
          { account: acc.user(account.id, q.toAsset), amount: pos(amountOut) },
          { account: acc.revenueSpread(q.toAsset), amount: pos(revenue) },
        ],
      }, tx);

      const fromFiat = isFiat(q.fromAsset);
      const toFiat = isFiat(q.toAsset);
      const vitaUsdt = this.vita.enabled && q.fromAsset === 'ARS' && q.toAsset === 'USDT';
      const item = await this.activity.add(tx, {
        accountId: account.id, type: 'CONVERSION', status: 'DONE', direction: 1, asset: q.toAsset, amount: amountOut, refId: conversion.id,
        title: fromFiat ? `Bought ${q.toAsset}` : toFiat ? `Sold ${q.fromAsset}` : `Swapped ${q.fromAsset} → ${q.toAsset}`,
        sub: vitaUsdt
          ? 'Vita Orchestrator · USDT TRC20'
          : fromFiat || toFiat ? `Instant conversion · ${fmtAssetAmount(q.fromAsset, amountIn)} ${q.fromAsset}` : 'Instant swap',
        detail: {
          accountName: account.name,
          rate: `1 ${q.fromAsset} = ${fmtAssetAmount(q.toAsset, q.rate.toFixed())} ${q.toAsset}`,
          ...(vitaUsdt ? { provider: 'vita' as const } : {}),
        },
      });
      return { conversionId: conversion.id, activityId: item.id, accountId: account.id, fromAsset: q.fromAsset, toAsset: q.toAsset, amountIn, amountOut };
    }, { timeout: 15_000 });

    if (out.fromAsset === 'ARS' && out.toAsset === 'USDT') await this.vita.settleReadyWallets();
    this.activity.notify(userId, out.accountId, out.activityId);
    return out;
  }
}
