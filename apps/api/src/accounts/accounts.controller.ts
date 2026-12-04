import { Body, Controller, Get, NotFoundException, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, CurrentUser, type AuthedUser } from '../common/auth.guard';
import { PrismaService } from '../infra/prisma.service';
import { AccountsService } from './accounts.service';
import { ActivityService } from './activity.service';

/** HALLEY-SPEC §5.3 — accounts, balances, activity. */
@UseGuards(AuthGuard)
@Controller()
export class AccountsController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly activity: ActivityService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('accounts')
  list(@CurrentUser() me: AuthedUser) {
    return this.accounts.list(me.id);
  }

  @Post('accounts')
  create(@CurrentUser() me: AuthedUser, @Body() body: { name?: string }) {
    return this.accounts.create(me.id, String(body.name ?? ''));
  }

  @Patch('accounts/:id')
  rename(@CurrentUser() me: AuthedUser, @Param('id') id: string, @Body() body: { name?: string }) {
    return this.accounts.rename(me.id, id, String(body.name ?? ''));
  }

  @Get('accounts/:id/balances')
  balances(@CurrentUser() me: AuthedUser, @Param('id') id: string) {
    return this.accounts.balances(me.id, id);
  }

  @Get('accounts/:id/activity')
  async accountActivity(@CurrentUser() me: AuthedUser, @Param('id') id: string, @Query('cursor') cursor?: string) {
    await this.accounts.owned(me.id, id);
    return this.activity.listForAccount(id, cursor);
  }

  @Get('accounts/:id/deposit-address')
  depositAddress(@CurrentUser() me: AuthedUser, @Param('id') id: string, @Query('asset') asset = '', @Query('chain') chain = '') {
    return this.accounts.depositAddress(me.id, id, asset.toUpperCase(), chain);
  }

  @Get('activity/:id')
  async activityItem(@CurrentUser() me: AuthedUser, @Param('id') id: string) {
    const row = await this.prisma.activity.findFirst({ where: { id, account: { userId: me.id } } });
    if (!row) throw new NotFoundException('Activity not found');
    return this.activity.toItem(row);
  }
}
