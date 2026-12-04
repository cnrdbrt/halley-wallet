// Auth without email (HALLEY-SPEC §3.8, §6.7): password and/or Telegram, a mandatory
// recovery code, optional TOTP/Telegram second factor.
import { Inject, Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  RECOVERY_ALPHABET, normalizeRecoveryCode, otpSchema, passwordSchema, recoveryCodeWellFormed, totpVerify, userHandleSchema,
  type LoginResult, type TwofaMethod,
} from '@halley/shared';
import { fail } from '../common/api-exception';
import { CONFIG, type Config } from '../config';
import { DemoSeedService } from '../demo/demo-seed.service';
import { AccountsService } from '../accounts/accounts.service';
import { PrismaService } from '../infra/prisma.service';
import { RedisService } from '../infra/redis.service';
import { SecretsService } from './secrets.service';
import { TelegramService } from '../telegram/telegram.service';

interface Challenge {
  userId: string | null;
  purpose: 'TG_LOGIN' | 'TWOFA';
  attempts: number;
}
const CHALLENGE_TTL = 5 * 60;
const RESET_TTL = 10 * 60;
const LINK_TTL_MS = 10 * 60_000;

@Injectable()
export class AuthService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly secrets: SecretsService,
    private readonly accounts: AccountsService,
    private readonly demo: DemoSeedService,
    private readonly telegram: TelegramService,
  ) {}

  // ---- sign-up ----
  private async createUser(init: Pick<User, 'authMethod' | 'userHandle' | 'passwordHash' | 'telegramUsername' | 'telegramChatId'>) {
    const recovery = await this.secrets.newRecoveryCode();
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { ...init, recoveryCodeHash: recovery.recoveryCodeHash, recoveryLookup: recovery.recoveryLookup },
      });
      if (this.config.isMock && this.config.DEMO_SEED) await this.demo.seed(tx, u.id);
      else await this.accounts.createIn(tx, u.id, 'Main', 'MAIN');
      return u;
    }, { timeout: 20_000 });
    return { user, recoveryCode: recovery.code };
  }

  async signupPassword(body: { userHandle: string; password: string }) {
    const handle = userHandleSchema.safeParse(body.userHandle);
    if (!handle.success) return fail('INVALID_HANDLE', handle.error.issues[0].message, 'userHandle');
    const pw = passwordSchema.safeParse(body.password);
    if (!pw.success) return fail('WEAK_PASSWORD', pw.error.issues[0].message, 'password');
    const userHandle = handle.data.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { userHandle } })) return fail('HANDLE_TAKEN', 'That username is taken', 'userHandle');
    return this.createUser({
      authMethod: 'PASSWORD', userHandle, passwordHash: await this.secrets.hash(pw.data), telegramUsername: null, telegramChatId: null,
    });
  }

  /** Telegram codes can only be verified by the bot. Until it exists, every Telegram path is closed outside mock mode. */
  private requireTelegram() {
    if (!this.config.features.telegram) fail('FEATURE_UNAVAILABLE', 'Telegram sign-in is coming soon', undefined, 503);
  }

  async newLinkCode(purpose: 'SIGNUP' | 'LINK_2FA' | 'LOGIN', userId?: string) {
    this.requireTelegram();
    const raw = Array.from(randomBytes(7), (b) => RECOVERY_ALPHABET[b & 31]).join('');
    const code = raw.slice(0, 3) + '-' + raw.slice(3);
    await this.prisma.telegramLink.create({ data: { code, purpose, userId, expiresAt: new Date(Date.now() + LINK_TTL_MS) } });
    return {
      linkCode: code,
      deepLink: this.telegram.deepLink(code),
      botUsername: this.telegram.username,
    };
  }

  /** Poll until the bot binds the deep-link (PumaPay-style — no OTP typing). */
  async telegramLinkStatus(linkCode: string) {
    this.requireTelegram();
    const link = await this.prisma.telegramLink.findUnique({ where: { code: linkCode } });
    if (!link || link.expiresAt < new Date()) return { status: 'expired' as const };
    if (link.confirmToken && link.chatId) {
      return {
        status: 'ready' as const,
        confirmToken: link.confirmToken,
        telegramUsername: (link.username ?? `id${link.chatId}`).replace(/^@/, '').toLowerCase(),
      };
    }
    // Mock without a live bot: auto-confirm so the UI can demo the PumaPay flow.
    if (!this.telegram.enabled && this.config.isMock) {
      const confirmToken = randomUUID();
      const telegramUsername = await this.nextDemoTelegramUsername();
      await this.prisma.telegramLink.update({
        where: { code: linkCode },
        data: {
          chatId: `mock:${confirmToken}`,
          username: telegramUsername,
          confirmToken,
          confirmedAt: new Date(),
        },
      });
      return { status: 'ready' as const, confirmToken, telegramUsername };
    }
    return { status: 'pending' as const };
  }

  private async nextDemoTelegramUsername() {
    for (let n = 1; ; n++) {
      const telegramUsername = n === 1 ? 'halley_demo' : `halley_demo${n}`;
      if (!(await this.prisma.user.findUnique({ where: { telegramUsername } }))) return telegramUsername;
    }
  }

  async takeLinkByConfirmToken(linkCode: string, purpose: 'SIGNUP' | 'LINK_2FA' | 'LOGIN', confirmToken: string, userId?: string) {
    this.requireTelegram();
    const link = await this.prisma.telegramLink.findUnique({ where: { code: linkCode } });
    if (!link || link.purpose !== purpose || link.expiresAt < new Date() || (userId && link.userId !== userId)) {
      return fail('LINK_EXPIRED', 'That Telegram link expired — go back and try again', 'code');
    }
    if (!link.confirmToken || link.confirmToken !== confirmToken || !link.chatId) {
      return fail('LINK_EXPIRED', 'Open the Telegram bot first and tap Start', 'code');
    }
    await this.prisma.telegramLink.delete({ where: { code: linkCode } });
    return link;
  }

  /**
   * The bot binds chatId/username to the link row and DMs the verification code.
   * MODE=mock with no bot: any 6 digits pass and a demo username is assigned.
   */
  async takeLinkCode(linkCode: string, purpose: 'SIGNUP' | 'LINK_2FA', code: string, userId?: string) {
    this.requireTelegram();
    const link = await this.prisma.telegramLink.findUnique({ where: { code: linkCode } });
    if (!link || link.purpose !== purpose || link.expiresAt < new Date() || (userId && link.userId !== userId)) {
      return fail('LINK_EXPIRED', 'That link code expired — go back and try again', 'code');
    }
    if (!otpSchema.safeParse(code).success) return fail('INVALID_CODE', 'Enter the 6-digit code from the bot', 'code');
    if (this.telegram.enabled) {
      if (!link.chatId) return fail('LINK_EXPIRED', 'Open the Telegram bot first — it has to send you a code', 'code');
      if (!(await this.telegram.checkOtp(`link:${linkCode}`, code))) {
        return fail('INVALID_CODE', 'That code isn’t right', 'code');
      }
    }
    await this.prisma.telegramLink.delete({ where: { code: linkCode } });
    return link;
  }

  private async demoTelegramIdentity() {
    for (let n = 1; ; n++) {
      const telegramUsername = n === 1 ? 'halley_demo' : `halley_demo${n}`;
      if (!(await this.prisma.user.findUnique({ where: { telegramUsername } }))) {
        return { telegramUsername, telegramChatId: `mock:${randomUUID()}` };
      }
    }
  }

  async signupTelegramVerify(body: { linkCode: string; code: string }) {
    const link = await this.takeLinkCode(body.linkCode, 'SIGNUP', body.code);
    return this.finishTelegramSignup(link);
  }

  /** PumaPay-style: bot already confirmed the deep link; exchange confirmToken for a session. */
  async signupTelegramComplete(body: { linkCode: string; confirmToken: string }) {
    const link = await this.takeLinkByConfirmToken(body.linkCode, 'SIGNUP', body.confirmToken);
    return this.finishTelegramSignup(link);
  }

  private async finishTelegramSignup(link: { chatId: string | null; username: string | null }) {
    const identity = link.chatId
      ? {
          telegramUsername: (link.username ?? `id${link.chatId}`).replace(/^@/, '').toLowerCase(),
          telegramChatId: link.chatId,
        }
      : await this.demoTelegramIdentity();
    if (await this.prisma.user.findUnique({ where: { telegramChatId: identity.telegramChatId } })) {
      return fail('HANDLE_TAKEN', 'That Telegram is already linked to an account', 'code');
    }
    const out = await this.createUser({ authMethod: 'TELEGRAM', userHandle: null, passwordHash: null, ...identity });
    return { ...out, telegramUsername: identity.telegramUsername };
  }

  async loginTelegramStart() {
    return this.newLinkCode('LOGIN');
  }

  async loginTelegramComplete(body: { linkCode: string; confirmToken: string }) {
    const link = await this.takeLinkByConfirmToken(body.linkCode, 'LOGIN', body.confirmToken);
    const chatId = link.chatId!;
    let user = await this.prisma.user.findUnique({ where: { telegramChatId: chatId } });
    if (!user && link.username) {
      user = await this.prisma.user.findUnique({ where: { telegramUsername: link.username.replace(/^@/, '').toLowerCase() } });
    }
    if (!user) return fail('INVALID_CREDENTIALS', 'No Halley account for that Telegram — create one first', undefined, 401);
    if (user.telegramChatId !== chatId) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { telegramChatId: chatId, telegramUsername: (link.username ?? user.telegramUsername)?.replace(/^@/, '').toLowerCase() },
      });
    }
    return this.afterPrimaryFactor(user);
  }

  // ---- login ----
  private async newChallenge(userId: string | null, purpose: Challenge['purpose']) {
    const challengeId = randomUUID();
    await this.redis.setJson(`challenge:${challengeId}`, { userId, purpose, attempts: 0 } satisfies Challenge, CHALLENGE_TTL);
    return challengeId;
  }

  /** Counts the attempt before checking anything, so guessing burns the challenge after 5 tries. */
  private async takeChallenge(challengeId: string, purpose: Challenge['purpose']): Promise<Challenge> {
    const key = `challenge:${challengeId}`;
    const c = await this.redis.getJson<Challenge>(key);
    if (!c || c.purpose !== purpose) return fail('CHALLENGE_EXPIRED', 'That code expired — start again', 'code');
    c.attempts += 1;
    if (c.attempts > 5) {
      await this.redis.client.del(key);
      return fail('TOO_MANY_ATTEMPTS', 'Too many attempts — start again', 'code');
    }
    await this.redis.client.set(key, JSON.stringify(c), 'KEEPTTL');
    return c;
  }

  private async afterPrimaryFactor(user: User): Promise<{ userId?: string; result: LoginResult }> {
    if (user.status !== 'ACTIVE') return fail('ACCOUNT_LOCKED', 'This account is locked — contact support', undefined, 403);
    if (user.twofaMethod) {
      const challengeId = await this.newChallenge(user.id, 'TWOFA');
      if (user.twofaMethod === 'TELEGRAM' && user.telegramChatId && this.telegram.enabled) {
        await this.telegram.sendTwofaCode(user.telegramChatId, challengeId).catch(() => undefined);
      }
      return { result: { twofaRequired: true, challengeId, twofaMethod: user.twofaMethod } };
    }
    return { userId: user.id, result: { twofaRequired: false } };
  }

  /** Passkey already proved device possession; still honour TOTP/Telegram 2FA when enabled. */
  afterPasskey(user: User) {
    return this.afterPrimaryFactor(user);
  }

  async loginPassword(body: { userHandle: string; password: string }, ip: string) {
    if (!(await this.redis.allow(`rl:login:${ip}`, 5, 60))) return fail('RATE_LIMITED', 'Too many attempts — wait a minute', undefined, 429);
    const user = await this.prisma.user.findUnique({ where: { userHandle: String(body.userHandle ?? '').trim().toLowerCase() } });
    const ok = await this.secrets.verify(user?.passwordHash, String(body.password ?? ''));
    if (!user || !ok) return fail('INVALID_CREDENTIALS', 'Wrong username or password', 'password', 401);
    return this.afterPrimaryFactor(user);
  }

  async loginTelegramSend(body: { telegramUsername: string }, ip: string) {
    this.requireTelegram();
    if (!(await this.redis.allow(`rl:tglogin:${ip}`, 5, 60))) return fail('RATE_LIMITED', 'Too many attempts — wait a minute', undefined, 429);
    const name = String(body.telegramUsername ?? '').trim().replace(/^@/, '').toLowerCase();
    const user = name ? await this.prisma.user.findUnique({ where: { telegramUsername: name } }) : null;
    // Always hand back a challenge so usernames can't be enumerated; the bot only DMs real users.
    const challengeId = await this.newChallenge(user?.id ?? null, 'TG_LOGIN');
    if (user?.telegramChatId && this.telegram.enabled) {
      await this.telegram.sendLoginCode(user.telegramChatId, challengeId).catch(() => undefined);
    }
    return { challengeId };
  }

  async loginTelegramVerify(body: { challengeId: string; code: string }) {
    this.requireTelegram();
    const c = await this.takeChallenge(body.challengeId, 'TG_LOGIN');
    if (!otpSchema.safeParse(body.code).success) return fail('INVALID_CODE', 'Enter the 6-digit code', 'code');
    if (this.telegram.enabled && !(await this.telegram.checkOtp(`login:${body.challengeId}`, body.code))) {
      return fail('INVALID_CODE', 'That code isn’t right', 'code');
    }
    const user = c.userId ? await this.prisma.user.findUnique({ where: { id: c.userId } }) : null;
    if (!user) return fail('INVALID_CODE', 'That code isn’t right', 'code');
    await this.redis.client.del(`challenge:${body.challengeId}`);
    // Telegram already proved possession of the chat; only TOTP adds a second factor.
    if (user.twofaMethod === 'TOTP') return this.afterPrimaryFactor(user);
    if (user.status !== 'ACTIVE') return fail('ACCOUNT_LOCKED', 'This account is locked — contact support', undefined, 403);
    return { userId: user.id, result: { twofaRequired: false } as LoginResult };
  }

  checkSecondFactor(user: User, method: TwofaMethod, code: string) {
    if (!otpSchema.safeParse(code).success) return fail('INVALID_CODE', 'Enter the 6-digit code', 'code');
    if (method === 'TOTP') {
      const secret = user.totpSecretEnc ? this.secrets.open(user.totpSecretEnc) : '';
      if (!secret || !totpVerify(secret, code)) return fail('INVALID_CODE', 'That code isn’t right', 'code');
    }
    // TELEGRAM codes are checked against OtpCode rows once the bot exists; only mock accepts any 6 digits.
    if (method === 'TELEGRAM') this.requireTelegram();
  }

  async twofaVerify(body: { challengeId: string; code: string }) {
    const c = await this.takeChallenge(body.challengeId, 'TWOFA');
    const user = c.userId ? await this.prisma.user.findUnique({ where: { id: c.userId } }) : null;
    if (!user?.twofaMethod) return fail('INVALID_CODE', 'That code isn’t right', 'code');
    if (user.twofaMethod === 'TELEGRAM' && this.telegram.enabled) {
      if (!(await this.telegram.checkOtp(`twofa:${body.challengeId}`, body.code))) {
        return fail('INVALID_CODE', 'That code isn’t right', 'code');
      }
    } else {
      this.checkSecondFactor(user, user.twofaMethod, body.code);
    }
    await this.redis.client.del(`challenge:${body.challengeId}`);
    return { userId: user.id };
  }

  async twofaResend(body: { challengeId: string }) {
    const c = await this.redis.getJson<Challenge>(`challenge:${body.challengeId}`);
    if (!c) return fail('CHALLENGE_EXPIRED', 'That code expired — start again', 'code');
    const user = c.userId ? await this.prisma.user.findUnique({ where: { id: c.userId } }) : null;
    if (user?.twofaMethod === 'TELEGRAM' && user.telegramChatId && this.telegram.enabled) {
      await this.telegram.sendTwofaCode(user.telegramChatId, body.challengeId);
    }
  }

  // ---- recovery ----
  async recover(body: { recoveryCode: string }, ip: string) {
    if (!(await this.redis.allow(`rl:recover:${ip}`, 5, 60))) return fail('RATE_LIMITED', 'Too many attempts — wait a minute', undefined, 429);
    const raw = String(body.recoveryCode ?? '');
    if (!recoveryCodeWellFormed(raw)) return fail('INVALID_RECOVERY', 'Recovery codes are 16 characters', 'recoveryCode');
    const code = normalizeRecoveryCode(raw);
    const user = await this.prisma.user.findUnique({ where: { recoveryLookup: this.secrets.recoveryLookup(code) } });
    const ok = await this.secrets.verify(user?.recoveryCodeHash, code);
    if (!user || !ok) return fail('INVALID_RECOVERY', 'That recovery code doesn’t match an account', 'recoveryCode');
    const resetToken = randomUUID();
    await this.redis.setJson(`reset:${resetToken}`, { userId: user.id }, RESET_TTL);
    return { resetToken };
  }

  async recoverPassword(body: { resetToken: string; password: string }) {
    const key = `reset:${body.resetToken}`;
    const t = await this.redis.getJson<{ userId: string }>(key);
    const user = t ? await this.prisma.user.findUnique({ where: { id: t.userId } }) : null;
    if (!user) return fail('RESET_EXPIRED', 'That took too long — enter your recovery code again');
    const pw = passwordSchema.safeParse(body.password);
    if (!pw.success) return fail('WEAK_PASSWORD', pw.error.issues[0].message, 'password');
    await this.redis.client.del(key);

    // Single use: the old code dies here and a fresh one is issued. Recovery also clears the
    // second factor (it may be what was lost) and kills every existing session.
    const recovery = await this.secrets.newRecoveryCode();
    const userHandle = user.userHandle ?? (await this.freeHandle(user.telegramUsername ?? `user_${user.id.slice(0, 6)}`));
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          authMethod: 'PASSWORD', userHandle, passwordHash: await this.secrets.hash(pw.data), twofaMethod: null, totpSecretEnc: null,
          totpPendingEnc: null, recoveryCodeHash: recovery.recoveryCodeHash, recoveryLookup: recovery.recoveryLookup,
        },
      }),
      this.prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    return { userId: user.id, recoveryCode: recovery.code, userHandle };
  }

  private async freeHandle(base: string) {
    const clean = base.toLowerCase().replace(/[^a-z0-9_.]/g, '').padEnd(6, '0').slice(0, 16);
    for (let n = 0; ; n++) {
      const candidate = n ? `${clean}${n}` : clean;
      if (!(await this.prisma.user.findUnique({ where: { userHandle: candidate } }))) return candidate;
    }
  }
}
