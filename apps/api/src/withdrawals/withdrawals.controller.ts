import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, CurrentUser, type AuthedUser } from '../common/auth.guard';
import { IdempotencyInterceptor, idempotencyKeyOf } from '../common/idempotency.interceptor';
import { PrismaService } from '../infra/prisma.service';
import { WithdrawalsService, type WithdrawalBody } from './withdrawals.service';

@UseGuards(AuthGuard)
@Controller('withdrawals')
export class WithdrawalsController {
  constructor(
    private readonly withdrawals: WithdrawalsService,
    private readonly prisma: PrismaService,
  ) {}

  @HttpCode(200)
  @Post('preview')
  preview(@CurrentUser() me: AuthedUser, @Body() body: WithdrawalBody) {
    return this.withdrawals.preview(me.id, body);
  }

  @UseInterceptors(IdempotencyInterceptor)
  @Post()
  create(@CurrentUser() me: AuthedUser, @Req() req: Request, @Body() body: WithdrawalBody) {
    return this.withdrawals.create(me.id, body, idempotencyKeyOf(req));
  }

  @Get(':id')
  async get(@CurrentUser() me: AuthedUser, @Param('id') id: string) {
    const w = await this.prisma.withdrawal.findFirst({ where: { id, account: { userId: me.id } } });
    if (!w) throw new NotFoundException('Withdrawal not found');
    return {
      id: w.id, status: w.status, asset: w.asset, chain: w.chain, toAddress: w.toAddress, amount: w.amount.toFixed(),
      fromAddress: w.fromAddress, txid: w.txid, activityId: w.activityId,
    };
  }
}
