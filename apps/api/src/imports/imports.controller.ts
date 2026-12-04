// Imports sweep (HALLEY-SPEC §3.7, §5.4). The secret exists only inside preview(): it is never
// stored, logged or echoed — the Import row holds addresses and amounts only.
// MODE=mock never derives keys: "found" balances are simulated from a hash of the input.
import { Body, Controller, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import {
  CRYPTO_ASSETS, D, fmtBal, getCrypto, importPreviewSchema, ledgerAccount as acc, mockAddress, neg, pos, toWire,
  type ChainId, type CryptoSymbol, type ImportFound, type ImportPreview,
} from '@halley/shared';
import type { z } from 'zod';
import { AccountsService } from '../accounts/accounts.service';
import { ActivityService } from '../accounts/activity.service';
import { fail } from '../common/api-exception';
import { AuthGuard, CurrentUser, type AuthedUser } from '../common/auth.guard';
import { FeatureGuard, RequireFeature } from '../common/feature.guard';
import { zBody } from '../common/zod.pipe';
import { PrismaService } from '../infra/prisma.service';
import { LedgerService } from '../ledger/ledger.service';
import { PricingService } from '../pricing/pricing.service';

function fnv(str: string) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

@RequireFeature('imports')
@UseGuards(AuthGuard, FeatureGuard)
@Controller('imports')
export class ImportsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly ledger: LedgerService,
    private readonly activity: ActivityService,
    private readonly pricing: PricingService,
  ) {}

  @HttpCode(200)
  @Post('preview')
  async preview(@CurrentUser() me: AuthedUser, @Body(zBody(importPreviewSchema)) body: z.infer<typeof importPreviewSchema>): Promise<ImportPreview> {
    const secret = body.secret.trim();
    const words = secret.split(/\s+/).filter(Boolean);
    if (body.kind === 'MNEMONIC' && words.length !== 12 && words.length !== 24) return fail('INVALID_SECRET', 'Enter all 12 or 24 words', 'secret');
    if (body.kind === 'PRIVATE_KEY' && !/^(0x)?[0-9a-fA-F]{64}$/.test(secret)) return fail('INVALID_SECRET', 'Key should be 64 hex characters', 'secret');

    const h = fnv(secret);
    const evm = secret.startsWith('0x');
    const amounts: Partial<Record<CryptoSymbol, number>> =
      body.kind === 'MNEMONIC'
        ? { USDT: h % 1500, TRX: h % 9000, SOL: (h % 400) / 10, BNB: (h % 30) / 10 }
        : evm ? { USDT: h % 900, BNB: (h % 50) / 10 } : { USDT: h % 900, TRX: h % 9000 };
    const chainFor = (sym: CryptoSymbol): ChainId => (sym === 'USDT' ? (body.kind === 'PRIVATE_KEY' && evm ? 'bnb' : 'tron') : getCrypto(sym).chains[0]);

    const importId = randomUUID();
    const found: ImportFound[] = CRYPTO_ASSETS.filter((a) => (amounts[a.symbol] ?? 0) > 0).map((a) => ({
      chain: chainFor(a.symbol), asset: a.symbol, amount: toWire(amounts[a.symbol]!, a.decimals),
      address: mockAddress(chainFor(a.symbol), `import:${importId}`),
    }));
    await this.prisma.import.create({
      data: { id: importId, userId: me.id, kind: body.kind, name: body.name, status: 'SCANNED', found: found as unknown as Prisma.InputJsonValue },
    });
    return { importId, found };
  }

  @HttpCode(200)
  @Post(':id/confirm')
  async confirm(@CurrentUser() me: AuthedUser, @Param('id') id: string) {
    const out = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.import.updateMany({ where: { id, userId: me.id, status: 'SCANNED' }, data: { status: 'CREDITED' } });
      if (claimed.count !== 1) return fail('NOT_FOUND', 'Import expired — scan the wallet again', undefined, 404);
      const imp = await tx.import.findUniqueOrThrow({ where: { id } });
      const found = imp.found as unknown as ImportFound[];
      const account = await this.accounts.createIn(tx, me.id, imp.name.trim().slice(0, 40) || 'Imported wallet', 'IMPORTED');
      await tx.import.update({ where: { id }, data: { accountId: account.id } });
      if (found.length) {
        await this.ledger.post({
          type: 'IMPORT_SWEEP', actor: 'worker:imports', refId: id, idempotencyKey: `import:${id}`,
          postings: found.flatMap((f) => [
            { account: acc.user(account.id, f.asset), amount: pos(f.amount) },
            { account: acc.custodyHot(f.chain, f.asset), amount: neg(f.amount) },
          ]),
        }, tx);
      }
      const totalUsd = found.reduce((s, f) => s.plus(D(f.amount).mul(this.pricing.price(f.asset))), D(0));
      const item = await this.activity.add(tx, {
        accountId: account.id, type: 'IMPORT', status: 'DONE', direction: 1, asset: 'USD', amount: totalUsd.toDecimalPlaces(2).toFixed(), refId: id,
        title: 'Imported wallet swept', sub: found.map((f) => `${fmtBal(f.amount)} ${f.asset}`).join(', ') || 'No balances found',
        detail: { accountName: account.name, method: 'Swept into custody' },
      });
      return { accountId: account.id, activityId: item.id };
    }, { timeout: 15_000 });
    this.activity.notify(me.id, out.accountId, out.activityId);
    return { accountId: out.accountId };
  }
}
