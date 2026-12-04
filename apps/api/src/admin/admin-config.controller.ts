// Operator console API, part two: pricing, rails, risk, settings, operators, approvals, audit.
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import type { AdminRole, Prisma } from '@prisma/client';
import { z } from 'zod';
import { ALL_ASSETS, FIAT_CODES, isFiat } from '@halley/shared';
import { fail } from '../common/api-exception';
import { PrismaService } from '../infra/prisma.service';
import { PricingService } from '../pricing/pricing.service';
import { SettingsService, type Settings } from '../settings/settings.service';
import { ADMIN_ROLES, AdminAuthService, type AdminIdentity } from './admin-auth.service';
import { AdminGuard, AuditInterceptor, CurrentAdmin, Roles } from './admin.guard';
import { ApprovalsService } from './approvals.service';

const symbols = ALL_ASSETS.map((a) => a.symbol);
const pairOk = (pair: string) => pair === '*' || (pair.split('/').length === 2 && pair.split('/').every((s) => symbols.includes(s as never)));

const ruleSchema = z.object({
  pair: z.string().refine(pairOk, 'Pair must be "*" or like "SOL/USDT"'),
  operation: z.enum(['CONVERT', 'SEND', 'CASH']),
  tier: z.number().int().min(0).max(2),
  /** 0–1000 bps: a fat-fingered 10,000 would hand users nothing for their money. */
  bps: z.number().int().min(0).max(1000),
});

const settingSchemas: { [K in keyof Settings]: z.ZodType<Settings[K]> } = {
  withdrawals_paused: z.boolean(),
  maintenance: z.boolean(),
  auto_approve_usd: z.number().min(0).max(1_000_000),
  daily_limit_usd: z.record(z.enum(['0', '1', '2']), z.number().min(0).max(10_000_000)),
};

const take = (v?: string) => Math.min(Math.max(Number(v) || 100, 1), 500);

@UseGuards(AdminGuard)
@UseInterceptors(AuditInterceptor)
@Controller('admin')
export class AdminConfigController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly settings: SettingsService,
    private readonly auth: AdminAuthService,
    private readonly approvals: ApprovalsService,
  ) {}

  // ------------------------------------------------------------------ 5. pricing

  @Get('pricing')
  async getPricing() {
    const rules = await this.prisma.spreadRule.findMany({ orderBy: [{ operation: 'asc' }, { pair: 'asc' }, { tier: 'asc' }] });
    return { prices: this.pricing.prices(), rules };
  }

  @Roles('OWNER', 'OPS')
  @Put('pricing/rules')
  async putRule(@Body() body: unknown, @CurrentAdmin() admin: AdminIdentity) {
    const r = ruleSchema.safeParse(body);
    if (!r.success) return fail('INVALID_REQUEST', r.error.issues[0].message, r.error.issues[0].path.join('.'));
    const { pair, operation, tier, bps } = r.data;
    return this.prisma.spreadRule.upsert({
      where: { pair_operation_tier: { pair, operation, tier } },
      create: { pair, operation, tier, bps, updatedBy: admin.email }, update: { bps, updatedBy: admin.email },
    });
  }

  @Roles('OWNER', 'OPS')
  @HttpCode(204)
  @Delete('pricing/rules/:id')
  async deleteRule(@Param('id') id: string) {
    const rule = await this.prisma.spreadRule.findUnique({ where: { id } });
    if (!rule) return fail('NOT_FOUND', 'Rule not found', undefined, 404);
    // Without a "*" fallback some pair would have no price at all and conversions would 503.
    if (rule.pair === '*' && rule.tier === 0) return fail('FALLBACK_REQUIRED', 'The tier-0 "*" rule is the fallback for every pair and can’t be deleted — edit it instead');
    await this.prisma.spreadRule.delete({ where: { id } });
  }

  // ------------------------------------------------------------------ 6. rails

  @Get('rails')
  async rails() {
    return this.prisma.depositInstruction.findMany({ orderBy: { currency: 'asc' } });
  }

  @Roles('OWNER', 'OPS')
  @Put('rails/:currency')
  async putRail(@Param('currency') currency: string, @Body() body: { rail?: string; details?: unknown }) {
    const cur = currency.toUpperCase();
    if (!isFiat(cur)) return fail('UNKNOWN_CURRENCY', `Currency must be one of ${FIAT_CODES.join(', ')}`);
    const details = z.array(z.tuple([z.string().trim().min(1).max(40), z.string().trim().min(1).max(200)])).min(1).max(12).safeParse(body.details);
    if (!details.success) return fail('INVALID_REQUEST', 'Details must be a list of [label, value] rows', 'details');
    const rail = String(body.rail ?? '').slice(0, 40) || (cur === 'ARS' ? 'AR_TRANSFER' : cur === 'EUR' ? 'EU_SEPA' : 'US_ACH');
    return this.prisma.depositInstruction.upsert({
      where: { currency: cur }, create: { currency: cur, rail, details: details.data as Prisma.InputJsonValue }, update: { rail, details: details.data as Prisma.InputJsonValue },
    });
  }

  // ------------------------------------------------------------------ 7. risk

  @Get('risk/flags')
  async flags(@Query('status') status?: string, @Query('take') n?: string) {
    return this.prisma.riskFlag.findMany({ where: status ? { status } : {}, orderBy: { createdAt: 'desc' }, take: take(n) });
  }

  @Roles('OWNER', 'COMPLIANCE', 'OPS')
  @HttpCode(200)
  @Post('risk/flags/:id')
  async decideFlag(@Param('id') id: string, @Body() body: { status?: string; note?: string }) {
    if (!['OPEN', 'CLEARED', 'CONFIRMED'].includes(String(body.status))) return fail('INVALID_STATUS', 'Status must be OPEN, CLEARED or CONFIRMED', 'status');
    return this.prisma.riskFlag.update({ where: { id }, data: { status: body.status, note: body.note?.slice(0, 500) } });
  }

  // ------------------------------------------------------------------ 8. settings + operators

  @Get('settings')
  getSettings() {
    return this.settings.all();
  }

  @Roles('OWNER', 'OPS')
  @Put('settings/:key')
  async putSetting(@Param('key') key: string, @Body() body: { value?: unknown }, @CurrentAdmin() admin: AdminIdentity) {
    const schema = settingSchemas[key as keyof Settings];
    if (!schema) return fail('UNKNOWN_SETTING', 'Unknown setting');
    const v = schema.safeParse(body.value);
    if (!v.success) return fail('INVALID_VALUE', v.error.issues[0].message, 'value');
    await this.settings.set(key as keyof Settings, v.data as never, admin.email);
    return this.settings.all();
  }

  @Get('admins')
  async admins() {
    const rows = await this.prisma.adminUser.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map((a) => ({ id: a.id, email: a.email, role: a.role, disabled: a.disabled, totpConfirmed: a.totpConfirmed, lastLoginAt: a.lastLoginAt?.getTime() ?? null }));
  }

  /** The response carries the new operator's TOTP secret exactly once — hand it over out of band. */
  @Roles('OWNER')
  @Post('admins')
  createAdmin(@Body() body: { email?: string; password?: string; role?: string }) {
    if (!ADMIN_ROLES.includes(body.role as AdminRole)) return fail('INVALID_ROLE', `Role must be one of ${ADMIN_ROLES.join(', ')}`, 'role');
    return this.auth.createAdmin({ email: String(body.email ?? ''), password: String(body.password ?? ''), role: body.role as AdminRole });
  }

  @Roles('OWNER')
  @HttpCode(200)
  @Post('admins/:id/disabled')
  async disableAdmin(@Param('id') id: string, @Body() body: { disabled?: boolean }, @CurrentAdmin() admin: AdminIdentity) {
    if (id === admin.id) return fail('NOT_YOURSELF', 'You can’t disable your own account');
    await this.auth.disable(id, body.disabled !== false);
    return { id, disabled: body.disabled !== false };
  }

  // ------------------------------------------------------------------ approvals

  @Get('approvals')
  async listApprovals(@Query('status') status?: string, @Query('take') n?: string) {
    const rows = await this.prisma.approval.findMany({ where: status ? { status } : {}, orderBy: { createdAt: 'desc' }, take: take(n) });
    const admins = await this.prisma.adminUser.findMany({ select: { id: true, email: true } });
    const email = (id: string | null) => (id ? (admins.find((a) => id.startsWith(a.id))?.email ?? id) : null);
    return rows.map((r) => ({ ...r, requestedByEmail: email(r.requestedBy), approvedByEmail: email(r.approvedBy), createdAt: r.createdAt.getTime(), decidedAt: r.decidedAt?.getTime() ?? null }));
  }

  @Roles('OWNER', 'OPS', 'COMPLIANCE')
  @HttpCode(200)
  @Post('approvals/:id/approve')
  approve(@Param('id') id: string, @CurrentAdmin() admin: AdminIdentity) {
    return this.approvals.decide(id, admin, true);
  }

  @Roles('OWNER', 'OPS', 'COMPLIANCE')
  @HttpCode(200)
  @Post('approvals/:id/reject')
  reject(@Param('id') id: string, @CurrentAdmin() admin: AdminIdentity) {
    return this.approvals.decide(id, admin, false);
  }

  // ------------------------------------------------------------------ 9. audit

  @Get('audit')
  async audit(@Query('q') q = '', @Query('take') n?: string) {
    const term = q.trim();
    const rows = await this.prisma.auditLog.findMany({
      where: term ? { OR: [{ action: { contains: term, mode: 'insensitive' } }, { target: { contains: term, mode: 'insensitive' } }] } : {},
      orderBy: { createdAt: 'desc' }, take: take(n),
    });
    const admins = await this.prisma.adminUser.findMany({ select: { id: true, email: true } });
    return rows.map((r) => ({ id: r.id, at: r.createdAt.getTime(), admin: admins.find((a) => a.id === r.adminId)?.email ?? null, action: r.action, target: r.target, ip: r.ip, detail: r.after }));
  }
}
