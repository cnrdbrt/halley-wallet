import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, CurrentUser, type AuthedUser } from '../common/auth.guard';
import { FeatureGuard, RequireFeature } from '../common/feature.guard';
import { IdempotencyInterceptor, idempotencyKeyOf } from '../common/idempotency.interceptor';
import { CashService } from './cash.service';

/** HALLEY-SPEC §5.7 — fiat rails. */
@RequireFeature('cash')
@UseGuards(AuthGuard, FeatureGuard)
@Controller()
export class CashController {
  constructor(private readonly cash: CashService) {}

  @Get('cash/instructions')
  instructions(@CurrentUser() me: AuthedUser, @Query('accountId') accountId = '', @Query('currency') currency = '') {
    return this.cash.instructions(me.id, { accountId, currency });
  }

  @UseInterceptors(IdempotencyInterceptor)
  @Post('cash/deposits')
  deposit(@CurrentUser() me: AuthedUser, @Body() body: { accountId: string; currency: string; amount: string; cuit?: string }) {
    return this.cash.deposit(me.id, body);
  }

  @UseInterceptors(IdempotencyInterceptor)
  @Post('cash/withdrawals')
  withdraw(
    @CurrentUser() me: AuthedUser,
    @Req() req: Request,
    @Body() body: { accountId: string; currency: string; amount: string; beneficiaryId?: string; beneficiary?: unknown; save?: boolean },
  ) {
    return this.cash.withdraw(me.id, body, idempotencyKeyOf(req));
  }

  @Get('beneficiaries')
  beneficiaries(@CurrentUser() me: AuthedUser, @Query('currency') currency = '') {
    return this.cash.beneficiaries(me.id, currency);
  }

  @Post('beneficiaries')
  addBeneficiary(@CurrentUser() me: AuthedUser, @Body() body: { currency: string; details: unknown }) {
    return this.cash.addBeneficiary(me.id, body);
  }

  @HttpCode(204)
  @Delete('beneficiaries/:id')
  removeBeneficiary(@CurrentUser() me: AuthedUser, @Param('id') id: string) {
    return this.cash.removeBeneficiary(me.id, id);
  }
}
