import { Body, Controller, HttpCode, Post, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { ALL_ASSETS, D, quoteRequestSchema, type AssetSymbol, type ConversionResult, type Quote } from '@halley/shared';
import { z } from 'zod';
import { AccountsService } from '../accounts/accounts.service';
import { fail } from '../common/api-exception';
import { AuthGuard, CurrentUser, type AuthedUser } from '../common/auth.guard';
import { IdempotencyInterceptor, idempotencyKeyOf } from '../common/idempotency.interceptor';
import { zBody } from '../common/zod.pipe';
import { PrismaService } from '../infra/prisma.service';
import { PricingService } from '../pricing/pricing.service';
import { ConversionsService } from './conversions.service';

const symbols = new Set<string>(ALL_ASSETS.map((a) => a.symbol));
const conversionBody = z.object({ quoteId: z.string().uuid() });

/** HALLEY-SPEC §5.5 — instant conversion between any two assets at a locked quote. */
@UseGuards(AuthGuard)
@Controller()
export class ConversionsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly pricing: PricingService,
    private readonly conversions: ConversionsService,
  ) {}

  @HttpCode(200)
  @Post('quotes')
  async quote(@CurrentUser() me: AuthedUser, @Body(zBody(quoteRequestSchema)) body: z.infer<typeof quoteRequestSchema>): Promise<Quote> {
    await this.accounts.owned(me.id, body.accountId);
    if (!symbols.has(body.fromAsset) || !symbols.has(body.toAsset)) return fail('UNKNOWN_ASSET', 'Unknown asset');
    if (body.fromAsset === body.toAsset) return fail('SAME_ASSET', 'Pick two different assets');
    if (D(body.amountIn).lte(0)) return fail('INVALID_AMOUNT', 'Enter an amount', 'amountIn');
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: me.id }, select: { kycTier: true } });
    const q = await this.pricing.quote({
      userId: me.id, accountId: body.accountId, tier: user.kycTier,
      fromAsset: body.fromAsset as AssetSymbol, toAsset: body.toAsset as AssetSymbol, amountIn: body.amountIn,
    });
    // No spread, mid or fee fields leave the server (§3.4).
    return {
      quoteId: q.id, fromAsset: q.fromAsset as AssetSymbol, toAsset: q.toAsset as AssetSymbol, amountIn: q.amountIn.toFixed(),
      rate: q.rate.toFixed(), amountOut: q.amountOut.toFixed(), expiresAt: q.expiresAt.getTime(),
    };
  }

  @HttpCode(200)
  @UseInterceptors(IdempotencyInterceptor)
  @Post('conversions')
  async convert(@CurrentUser() me: AuthedUser, @Req() req: Request, @Body(zBody(conversionBody)) body: { quoteId: string }): Promise<ConversionResult> {
    const out = await this.conversions.execute(me.id, body.quoteId, idempotencyKeyOf(req));
    return { conversionId: out.conversionId, activityId: out.activityId };
  }
}
