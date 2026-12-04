// Operator console API (HALLEY-SPEC §5.9, §8): dashboard, custody, users, transactions.
// Reads are open to every admin role; each write names the roles that may perform it.
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { ALL_ASSETS, CRYPTO_SYMBOLS, D, FIAT_CODES, type AssetSymbol, type ChainId } from '@halley/shared';
import { AccountsService } from '../accounts/accounts.service';
import { ActivityService } from '../accounts/activity.service';
import { ChainsService } from '../chains/chains.service';
import { SignerClient } from '../chains/signer.client';
import { fail } from '../common/api-exception';
import { CONFIG, type Config } from '../config';
import { SolvencyService } from '../deposits/solvency.service';
import { PrismaService } from '../infra/prisma.service';
import { SettlementService } from '../jobs/settlement.service';
import { LedgerService, ledgerAccount as acc } from '../ledger/ledger.service';
import { PricingService } from '../pricing/pricing.service';
import { SettingsService } from '../settings/settings.service';
import { WithdrawalsService } from '../withdrawals/withdrawals.service';
import { AdminAuthService, type AdminIdentity } from './admin-auth.service';
import { AdminGuard, AuditInterceptor, CurrentAdmin, Roles } from './admin.guard';
import { ApprovalsService } from './approvals.service';
import { CardsService } from '../cards/cards.service';

const page = (v?: string) => Math.min(Math.max(Number(v) || 50, 1), 200);
const dec = (d: Prisma.Decimal | null | undefined) => (d ? d.toFixed() : '0');

@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    private readonly auth: AdminAuthService,
    private readonly prisma: PrismaService,
  ) {}

  @HttpCode(200)
  @Post('login')
  async login(@Body() body: { email?: string; password?: string; code?: string }, @Req() req: Request) {
    const email = String(body.email ?? '').trim().toLowerCase().slice(0, 120);
    try {
      const out = await this.auth.login(body, req.ip ?? 'unknown');
      await this.prisma.auditLog.create({ data: { adminId: out.admin.id, action: 'LOGIN', target: email, ip: req.ip } });
      return out;
    } catch (e) {
      await this.prisma.auditLog.create({ data: { action: 'LOGIN_FAILED', target: email, ip: req.ip } });
      throw e;
    }
  }

  @UseGuards(AdminGuard)
  @Get('me')
  me(@CurrentAdmin() admin: AdminIdentity) {
    return admin;
  }

  @UseGuards(AdminGuard)
  @Roles('OWNER', 'OPS', 'SUPPORT', 'COMPLIANCE', 'READONLY')
  @HttpCode(204)
  @Post('logout')
  async logout(@CurrentAdmin() admin: AdminIdentity) {
    await this.auth.logout(admin.sessionId);
  }
}

@UseGuards(AdminGuard)
@UseInterceptors(AuditInterceptor)
@Controller('admin')
export class AdminController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly pricing: PricingService,
    private readonly chains: ChainsService,
    private readonly signer: SignerClient,
    private readonly solvency: SolvencyService,
    private readonly settings: SettingsService,
    private readonly withdrawals: WithdrawalsService,
    private readonly approvals: ApprovalsService,
    private readonly accounts: AccountsService,
    private readonly activity: ActivityService,
    private readonly jobs: SettlementService,
    private readonly cards: CardsService,
  ) {}

  // ------------------------------------------------------------------ 1. dashboard

  @Get('metrics')
  async metrics() {
    const since = new Date(Date.now() - 86_400_000);
    const prices = this.pricing.prices();
    const usd = (asset: string, amount: string) => Number(amount) * Number(prices[asset as AssetSymbol] ?? 0);

    const assets = await Promise.all(ALL_ASSETS.map(async (a) => {
      const owed = await this.ledger.totalUserLiability(a.symbol);
      const revenue = await this.ledger.balanceOf(acc.revenueSpread(a.symbol));
      return { asset: a.symbol, kind: a.kind, userBalances: owed.toFixed(), userBalancesUsd: usd(a.symbol, owed.toFixed()), spreadRevenue: revenue.toFixed(), price: prices[a.symbol] };
    }));
    const [users, pendingApproval, inFlight, openFlags, pendingApprovals, conversions, withdrawals, deposits] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.withdrawal.count({ where: { status: 'REQUESTED' } }),
      this.prisma.withdrawal.count({ where: { status: { in: ['APPROVED', 'GAS_FUNDED', 'BROADCAST'] } } }),
      this.prisma.riskFlag.count({ where: { status: 'OPEN' } }),
      this.prisma.approval.count({ where: { status: 'PENDING' } }),
      this.prisma.conversion.findMany({ where: { createdAt: { gt: since } }, select: { fromAsset: true, amountIn: true } }),
      this.prisma.withdrawal.findMany({ where: { createdAt: { gt: since }, status: 'CONFIRMED' }, select: { asset: true, amount: true } }),
      this.prisma.deposit.findMany({ where: { createdAt: { gt: since } }, select: { asset: true, amount: true } }),
    ]);
    const sum = (rows: { asset?: string; fromAsset?: string; amount?: Prisma.Decimal; amountIn?: Prisma.Decimal }[]) =>
      rows.reduce((s, r) => s + usd(r.asset ?? r.fromAsset!, dec(r.amount ?? r.amountIn)), 0);

    return {
      mode: this.config.MODE,
      features: this.config.features,
      settings: await this.settings.all(),
      signer: this.config.isMock ? null : await this.signer.health(),
      solvency: this.config.isMock ? null : await this.solvency.latest(),
      totals: { users, pendingApproval, inFlight, openFlags, pendingApprovals, custodyUsd: assets.reduce((s, a) => s + a.userBalancesUsd, 0) },
      volume24h: { conversionsUsd: sum(conversions), conversions: conversions.length, withdrawalsUsd: sum(withdrawals), withdrawals: withdrawals.length, depositsUsd: sum(deposits), deposits: deposits.length },
      assets,
      oracle: Object.fromEntries(ALL_ASSETS.map((a) => [a.symbol, Number(prices[a.symbol]) > 0])),
    };
  }

  // ------------------------------------------------------------------ 2. custody

  @Get('custody')
  async custody() {
    const out = [];
    for (const adapter of this.chains.all()) {
      const chain = adapter.chain;
      const [depositAddresses, pool, unswept] = await Promise.all([
        this.prisma.depositAddress.count({ where: { chain } }),
        this.prisma.outboundAddress.groupBy({ by: ['status'], where: { chain }, _count: true }),
        this.prisma.deposit.groupBy({ by: ['asset'], where: { chain, status: 'CREDITED' }, _sum: { amount: true }, _count: true }),
      ]);
      let hot: { address: string; balances: Record<string, string> } | { error: string } | null = null;
      if (adapter.net) {
        try {
          const address = await adapter.derive('hot', 0);
          const balances: Record<string, string> = {};
          for (const asset of CRYPTO_SYMBOLS.filter((a) => adapter.supports(a))) balances[asset] = await adapter.getBalance(address, asset);
          hot = { address, balances };
        } catch (e) {
          hot = { error: (e as Error).message };
        }
      }
      out.push({
        chain, network: adapter.net?.label ?? 'Simulated', hot, depositAddresses,
        outboundPool: Object.fromEntries(pool.map((p) => [p.status, p._count])),
        unswept: unswept.map((u) => ({ asset: u.asset, amount: dec(u._sum.amount), deposits: u._count })),
      });
    }
    return out;
  }

  /** Queue a sweep for every deposit address on this chain that still holds credited funds. */
  @Roles('OWNER', 'OPS')
  @HttpCode(200)
  @Post('custody/:chain/sweep')
  async sweep(@Param('chain') chain: string) {
    if (!this.chains.get(chain as ChainId)?.net) return fail('NOT_AVAILABLE', 'Sweeps only exist on real networks');
    const rows = await this.prisma.deposit.findMany({ where: { chain, status: 'CREDITED' }, select: { address: true, asset: true }, distinct: ['address', 'asset'] });
    const addresses = await this.prisma.depositAddress.findMany({ where: { address: { in: rows.map((r) => r.address) } }, select: { id: true, address: true } });
    for (const r of rows) {
      const da = addresses.find((a) => a.address === r.address);
      if (da) await this.jobs.schedule('SWEEP', `${da.id}:${r.asset}`);
    }
    return { queued: rows.length };
  }

  // ------------------------------------------------------------------ 3. users

  @Get('users')
  async users(@Query('q') q = '', @Query('take') take?: string) {
    const term = q.trim();
    const rows = await this.prisma.user.findMany({
      where: term ? { OR: [{ userHandle: { contains: term.toLowerCase() } }, { telegramUsername: { contains: term.toLowerCase() } }, { id: term }] } : {},
      orderBy: { createdAt: 'desc' }, take: page(take), include: { _count: { select: { accounts: true } } },
    });
    return rows.map((u) => ({
      id: u.id, userHandle: u.userHandle, telegramUsername: u.telegramUsername, authMethod: u.authMethod, twofaMethod: u.twofaMethod,
      kycTier: u.kycTier, status: u.status, accounts: u._count.accounts, createdAt: u.createdAt.getTime(),
    }));
  }

  @Get('users/:id')
  async user(@Param('id') id: string) {
    const u = await this.prisma.user.findUnique({ where: { id }, include: { accounts: { orderBy: { index: 'asc' } } } });
    if (!u) return fail('NOT_FOUND', 'User not found', undefined, 404);
    const accounts = await Promise.all(u.accounts.map(async (a) => ({
      id: a.id, name: a.name, kind: a.kind,
      balances: (await this.accounts.balances(u.id, a.id)).filter((b) => D(b.amount).gt(0)),
      depositAddresses: await this.prisma.depositAddress.findMany({ where: { accountId: a.id }, select: { chain: true, address: true } }),
    })));
    const [sessions, activity, flags] = await Promise.all([
      this.prisma.session.findMany({ where: { userId: id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' }, take: 10 }),
      this.prisma.activity.findMany({ where: { account: { userId: id } }, orderBy: { createdAt: 'desc' }, take: 25 }),
      this.prisma.riskFlag.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
    ]);
    return {
      // Never the password hash, recovery hash or TOTP secret — the console has no use for them.
      profile: {
        id: u.id, userHandle: u.userHandle, telegramUsername: u.telegramUsername, authMethod: u.authMethod, twofaMethod: u.twofaMethod,
        kycTier: u.kycTier, status: u.status, displayCurrency: u.displayCurrency, createdAt: u.createdAt.getTime(),
      },
      accounts,
      sessions: sessions.map((s) => ({ id: s.id, deviceLabel: s.deviceLabel, ip: s.ip, createdAt: s.createdAt.getTime() })),
      activity: activity.map((a) => this.activity.toItem(a)),
      flags,
    };
  }

  @Roles('OWNER', 'OPS', 'SUPPORT', 'COMPLIANCE')
  @HttpCode(200)
  @Post('users/:id/status')
  async setStatus(@Param('id') id: string, @Body() body: { status?: string; reason?: string }) {
    if (body.status !== 'ACTIVE' && body.status !== 'FROZEN') return fail('INVALID_STATUS', 'Status must be ACTIVE or FROZEN', 'status');
    if (!body.reason || body.reason.trim().length < 5) return fail('REASON_REQUIRED', 'Say why — it goes in the audit log', 'reason');
    await this.prisma.user.update({ where: { id }, data: { status: body.status } });
    // A frozen user is signed out everywhere; the auth guard rejects them from then on.
    if (body.status === 'FROZEN') await this.prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    return { id, status: body.status };
  }

  @Roles('OWNER', 'OPS', 'SUPPORT', 'COMPLIANCE')
  @HttpCode(200)
  @Post('users/:id/force-logout')
  async forceLogout(@Param('id') id: string) {
    const r = await this.prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    return { revoked: r.count };
  }

  @Roles('OWNER', 'COMPLIANCE')
  @HttpCode(200)
  @Post('users/:id/kyc-tier')
  async kycTier(@Param('id') id: string, @Body() body: { tier?: number }) {
    if (!Number.isInteger(body.tier) || body.tier! < 0 || body.tier! > 2) return fail('INVALID_TIER', 'Tier must be 0, 1 or 2', 'tier');
    await this.prisma.user.update({ where: { id }, data: { kycTier: body.tier } });
    return { id, kycTier: body.tier };
  }

  @Roles('OWNER', 'OPS', 'SUPPORT', 'COMPLIANCE')
  @HttpCode(200)
  @Post('users/:id/reset-2fa')
  reset2fa(@Param('id') id: string, @Body() body: { reason?: string }, @CurrentAdmin() admin: AdminIdentity) {
    return this.approvals.request('RESET_2FA', { userId: id }, String(body.reason ?? ''), admin);
  }

  @Roles('OWNER', 'OPS')
  @HttpCode(200)
  @Post('ledger/adjustments')
  adjust(@Body() body: { accountId?: string; asset?: string; amount?: string; note?: string; reason?: string }, @CurrentAdmin() admin: AdminIdentity) {
    const { reason, ...payload } = body;
    return this.approvals.request('LEDGER_ADJUSTMENT', payload, String(reason ?? ''), admin);
  }

  // ------------------------------------------------------------------ 4. transactions

  @Get('tx/withdrawals')
  async txWithdrawals(@Query('status') status?: string, @Query('take') take?: string) {
    const rows = await this.prisma.withdrawal.findMany({
      where: status ? { status: status as never } : {}, orderBy: { createdAt: 'desc' }, take: page(take),
      include: { account: { select: { name: true, user: { select: { id: true, userHandle: true, telegramUsername: true, kycTier: true } } } } },
    });
    return rows.map((w) => ({
      id: w.id, status: w.status, asset: w.asset, chain: w.chain, amount: dec(w.amount), amountUsd: Number(w.amount) * this.pricing.priceOrZero(w.asset as AssetSymbol),
      toAddress: w.toAddress, fromAddress: w.fromAddress, txid: w.txid, fundTxid: w.fundTxid, gasTxid: w.gasTxid, error: w.error,
      explorerUrl: w.txid ? this.chains.get(w.chain as ChainId).explorerTx(w.txid) : null,
      approvedBy: w.approvedBy, rejectedBy: w.rejectedBy, createdAt: w.createdAt.getTime(), updatedAt: w.updatedAt.getTime(),
      account: w.account.name, user: w.account.user,
    }));
  }

  @Roles('OWNER', 'OPS', 'COMPLIANCE')
  @HttpCode(200)
  @Post('tx/withdrawals/:id/approve')
  async approveWithdrawal(@Param('id') id: string, @CurrentAdmin() admin: AdminIdentity) {
    await this.withdrawals.approve(id, admin.id);
    return { id, status: 'APPROVED' };
  }

  @Roles('OWNER', 'OPS', 'COMPLIANCE')
  @HttpCode(200)
  @Post('tx/withdrawals/:id/reject')
  async rejectWithdrawal(@Param('id') id: string, @Body() body: { reason?: string }, @CurrentAdmin() admin: AdminIdentity) {
    if (!body.reason || body.reason.trim().length < 5) return fail('REASON_REQUIRED', 'Say why — it goes in the audit log', 'reason');
    await this.withdrawals.reject(id, admin.id, body.reason.trim());
    return { id, status: 'REFUNDED' };
  }

  /** Re-queue a stuck withdrawal. The state machine is idempotent, so this can only help. */
  @Roles('OWNER', 'OPS')
  @HttpCode(200)
  @Post('tx/withdrawals/:id/retry')
  async retryWithdrawal(@Param('id') id: string) {
    await this.jobs.schedule('WITHDRAWAL', id);
    return { id, queued: true };
  }

  @Get('tx/deposits')
  async txDeposits(@Query('take') take?: string) {
    const rows = await this.prisma.deposit.findMany({ orderBy: { createdAt: 'desc' }, take: page(take), include: { account: { select: { name: true, user: { select: { id: true, userHandle: true, telegramUsername: true } } } } } });
    return rows.map((d) => ({
      id: d.id, status: d.status, asset: d.asset, chain: d.chain, amount: dec(d.amount), address: d.address, fromAddress: d.fromAddress,
      txid: d.txid.startsWith('bal:') ? null : d.txid, sweepTxid: d.sweepTxid, createdAt: d.createdAt.getTime(), account: d.account.name, user: d.account.user,
      explorerUrl: d.txid.startsWith('bal:') ? null : this.chains.get(d.chain as ChainId).explorerTx(d.txid),
    }));
  }

  @Get('tx/conversions')
  async txConversions(@Query('take') take?: string) {
    const rows = await this.prisma.conversion.findMany({ orderBy: { createdAt: 'desc' }, take: page(take), include: { account: { select: { name: true, user: { select: { id: true, userHandle: true, telegramUsername: true } } } } } });
    // The spread is visible here and only here: it is the operator's revenue, never shown to users (§3.4).
    return rows.map((c) => ({
      id: c.id, fromAsset: c.fromAsset, toAsset: c.toAsset, amountIn: dec(c.amountIn), amountOut: dec(c.amountOut), rate: dec(c.rate), spreadBps: c.spreadBps,
      createdAt: c.createdAt.getTime(), account: c.account.name, user: c.account.user,
    }));
  }

  @Get('tx/fiat')
  async txFiat(@Query('take') take?: string) {
    const rows = await this.prisma.fiatTransfer.findMany({ orderBy: { createdAt: 'desc' }, take: page(take), include: { account: { select: { name: true, user: { select: { id: true, userHandle: true, telegramUsername: true } } } } } });
    return rows.map((t) => ({
      id: t.id, status: t.status, direction: t.direction, currency: t.currency, rail: t.rail, amount: dec(t.amount), reference: t.reference,
      createdAt: t.createdAt.getTime(), account: t.account.name, user: t.account.user,
    }));
  }

  @Get('meta')
  meta() {
    return { mode: this.config.MODE, assets: ALL_ASSETS.map((a) => a.symbol), fiat: FIAT_CODES, crypto: CRYPTO_SYMBOLS };
  }

  @Get('cards/rail')
  cardsRail() {
    return this.cards.railStatus();
  }

  @Get('cards')
  async cardsList(@Query('take') take?: string) {
    const rows = await this.prisma.card.findMany({ orderBy: { createdAt: 'desc' }, take: page(take) });
    return rows;
  }

  @Roles('OWNER', 'OPS')
  @HttpCode(200)
  @Post('cards/topups')
  cardsTopup(@Body() body: { amountUsd?: number }, @Req() req: Request) {
    const n = Number(body.amountUsd);
    return this.cards.createTopup(n, `admin-topup:${req.ip}:${n}:${Date.now()}`);
  }
}
