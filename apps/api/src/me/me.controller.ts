import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';
import { z } from 'zod';
import {
  ACCENTS, ALL_ASSETS, FIAT_CODES, generateTotpSecret, otpauthUrl, passwordSchema, totpVerify,
  type Me, type SecurityInfo,
} from '@halley/shared';
import { AuthService } from '../auth/auth.service';
import { PasskeysService } from '../auth/passkeys.service';
import { SecretsService } from '../auth/secrets.service';
import { TokensService } from '../auth/tokens.service';
import { fail } from '../common/api-exception';
import { AuthGuard, CurrentUser, type AuthedUser } from '../common/auth.guard';
import { zBody } from '../common/zod.pipe';
import { PrismaService } from '../infra/prisma.service';

const symbols = ALL_ASSETS.map((a) => a.symbol) as [string, ...string[]];
const mePatch = z
  .object({
    displayCurrency: z.enum(FIAT_CODES as [string, ...string[]]),
    theme: z.enum(['dark', 'light']),
    accent: z.enum(ACCENTS.map((a) => a.id) as [string, ...string[]]),
    hideBalances: z.boolean(),
    hiddenAssets: z.array(z.enum(symbols)).max(symbols.length),
    assetSort: z.enum(['value', 'valueAsc', 'default']),
  })
  .partial()
  .strict();

const toMe = (u: User): Me =>
  ({
    id: u.id, userHandle: u.userHandle, authMethod: u.authMethod, telegramUsername: u.telegramUsername, kycTier: u.kycTier,
    displayCurrency: u.displayCurrency, theme: u.theme, accent: u.accent, hideBalances: u.hideBalances,
    hiddenAssets: u.hiddenAssets, assetSort: u.assetSort,
  }) as Me;

/** HALLEY-SPEC §5.2 — profile & security. */
@UseGuards(AuthGuard)
@Controller()
export class MeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretsService,
    private readonly tokens: TokensService,
    private readonly auth: AuthService,
    private readonly passkeys: PasskeysService,
  ) {}

  private async user(id: string) {
    const u = await this.prisma.user.findUnique({ where: { id } });
    return u ?? fail('UNAUTHENTICATED', 'Please log in again', undefined, 401);
  }

  @Get('me')
  async me(@CurrentUser() me: AuthedUser) {
    return toMe(await this.user(me.id));
  }

  @Patch('me')
  async patch(@CurrentUser() me: AuthedUser, @Body(zBody(mePatch)) body: z.infer<typeof mePatch>) {
    return toMe(await this.prisma.user.update({ where: { id: me.id }, data: body }));
  }

  @Get('security')
  async security(@CurrentUser() me: AuthedUser): Promise<SecurityInfo> {
    const u = await this.user(me.id);
    const sessions = await this.prisma.session.findMany({
      where: { userId: me.id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' }, take: 20,
    });
    return {
      authMethod: u.authMethod, twofaMethod: u.twofaMethod, telegramLinked: !!u.telegramChatId,
      passkeys: await this.passkeys.list(me.id),
      sessions: sessions.map((s) => ({ id: s.id, deviceLabel: s.deviceLabel, createdAt: s.createdAt.getTime(), current: s.id === me.sessionId })),
    };
  }

  @HttpCode(204)
  @Delete('security/passkeys/:id')
  removePasskey(@CurrentUser() me: AuthedUser, @Param('id') id: string) {
    return this.passkeys.remove(me.id, id);
  }

  @HttpCode(204)
  @Post('security/password')
  async changePassword(@CurrentUser() me: AuthedUser, @Body() body: { password?: string }) {
    const pw = passwordSchema.safeParse(body.password);
    if (!pw.success) return fail('WEAK_PASSWORD', pw.error.issues[0].message, 'password');
    await this.prisma.user.update({ where: { id: me.id }, data: { passwordHash: await this.secrets.hash(pw.data) } });
    // Every other device is signed out; this one keeps working.
    await this.tokens.revokeAll(me.id, me.sessionId);
  }

  @HttpCode(200)
  @Post('security/recovery/regenerate')
  async regenerateRecovery(@CurrentUser() me: AuthedUser) {
    const r = await this.secrets.newRecoveryCode();
    await this.prisma.user.update({ where: { id: me.id }, data: { recoveryCodeHash: r.recoveryCodeHash, recoveryLookup: r.recoveryLookup } });
    return { recoveryCode: r.code };
  }

  @HttpCode(200)
  @Post('security/totp/setup')
  async totpSetup(@CurrentUser() me: AuthedUser) {
    const u = await this.user(me.id);
    const secret = generateTotpSecret();
    await this.prisma.user.update({ where: { id: me.id }, data: { totpPendingEnc: this.secrets.seal(secret) } });
    return { secret, otpauthUrl: otpauthUrl(secret, u.userHandle ?? u.telegramUsername ?? 'wallet') };
  }

  @HttpCode(204)
  @Post('security/totp/enable')
  async totpEnable(@CurrentUser() me: AuthedUser, @Body() body: { code?: string }) {
    const u = await this.user(me.id);
    const secret = u.totpPendingEnc ? this.secrets.open(u.totpPendingEnc) : '';
    if (!secret || !totpVerify(secret, String(body.code ?? ''))) {
      return fail('INVALID_CODE', 'That code isn’t right — check your authenticator app', 'code');
    }
    await this.prisma.user.update({
      where: { id: me.id }, data: { totpSecretEnc: this.secrets.seal(secret), totpPendingEnc: null, twofaMethod: 'TOTP' },
    });
  }

  @HttpCode(200)
  @Post('security/telegram/link/start')
  telegramLinkStart(@CurrentUser() me: AuthedUser) {
    return this.auth.newLinkCode('LINK_2FA', me.id);
  }

  @HttpCode(204)
  @Post('security/telegram/link/verify')
  async telegramLinkVerify(@CurrentUser() me: AuthedUser, @Body() body: { linkCode?: string; code?: string }) {
    const link = await this.auth.takeLinkCode(String(body.linkCode ?? ''), 'LINK_2FA', String(body.code ?? ''), me.id);
    await this.applyTelegram2fa(me.id, link);
  }

  /** PumaPay-style: bot confirmed the deep link; enable Telegram 2FA without typing OTP. */
  @HttpCode(204)
  @Post('security/telegram/link/complete')
  async telegramLinkComplete(
    @CurrentUser() me: AuthedUser,
    @Body() body: { linkCode?: string; confirmToken?: string },
  ) {
    const link = await this.auth.takeLinkByConfirmToken(
      String(body.linkCode ?? ''),
      'LINK_2FA',
      String(body.confirmToken ?? ''),
      me.id,
    );
    await this.applyTelegram2fa(me.id, link);
  }

  private async applyTelegram2fa(userId: string, link: { chatId: string | null; username: string | null }) {
    const u = await this.user(userId);
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        twofaMethod: 'TELEGRAM',
        telegramChatId: link.chatId ?? u.telegramChatId ?? `mock:${userId}`,
        telegramUsername: (link.username ?? u.telegramUsername ?? `halley_${userId.slice(0, 8)}`).replace(/^@/, '').toLowerCase(),
      },
    });
  }

  @HttpCode(204)
  @Delete('security/2fa')
  async disable2fa(@CurrentUser() me: AuthedUser) {
    await this.prisma.user.update({ where: { id: me.id }, data: { twofaMethod: null, totpSecretEnc: null, totpPendingEnc: null } });
  }

  @HttpCode(204)
  @Delete('security/sessions/:id')
  async revokeSession(@CurrentUser() me: AuthedUser, @Param('id') id: string) {
    await this.prisma.session.updateMany({ where: { id, userId: me.id, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
