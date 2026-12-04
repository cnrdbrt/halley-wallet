// Operator accounts (HALLEY-SPEC §8): email + password + mandatory TOTP, opaque session tokens
// (only their hash is stored), 8-hour sessions, optional IP allow-list.
import { Inject, Injectable } from '@nestjs/common';
import type { AdminRole, AdminUser } from '@prisma/client';
import { z } from 'zod';
import { generateTotpSecret, otpauthUrl, passwordSchema, totpVerify } from '@halley/shared';
import { SecretsService } from '../auth/secrets.service';
import { fail } from '../common/api-exception';
import { randomToken, sha256Hex } from '../common/crypto';
import { CONFIG, type Config } from '../config';
import { PrismaService } from '../infra/prisma.service';
import { RedisService } from '../infra/redis.service';

const SESSION_MS = 8 * 3_600_000;
export const ADMIN_ROLES = ['OWNER', 'OPS', 'SUPPORT', 'COMPLIANCE', 'READONLY'] as const;
const emailSchema = z.string().trim().toLowerCase().email().max(120);
/** Operators hold the keys to everyone's money: longer minimum than end users. */
const adminPassword = passwordSchema.min(12, 'Use at least 12 characters');

export interface AdminIdentity {
  id: string;
  email: string;
  role: AdminRole;
  sessionId: string;
}

@Injectable()
export class AdminAuthService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly secrets: SecretsService,
  ) {}

  /** Returns the TOTP enrolment details exactly once; they are never retrievable again. */
  async createAdmin(input: { email: string; password: string; role: AdminRole }) {
    const email = emailSchema.safeParse(input.email);
    if (!email.success) return fail('INVALID_EMAIL', 'Enter a valid email', 'email');
    const pw = adminPassword.safeParse(input.password);
    if (!pw.success) return fail('WEAK_PASSWORD', pw.error.issues[0].message, 'password');
    if (await this.prisma.adminUser.findUnique({ where: { email: email.data } })) return fail('EMAIL_TAKEN', 'That admin already exists', 'email');
    const secret = generateTotpSecret();
    const admin = await this.prisma.adminUser.create({
      data: { email: email.data, role: input.role, passwordHash: await this.secrets.hash(pw.data), totpSecretEnc: this.secrets.seal(secret) },
    });
    return { id: admin.id, email: admin.email, role: admin.role, totpSecret: secret, otpauthUrl: otpauthUrl(secret, admin.email, 'Halley Admin') };
  }

  async login(body: { email?: string; password?: string; code?: string }, ip: string) {
    if (!(await this.redis.allow(`rl:admin-login:${ip}`, 5, 60))) return fail('RATE_LIMITED', 'Too many attempts — wait a minute', undefined, 429);
    const admin = await this.prisma.adminUser.findUnique({ where: { email: String(body.email ?? '').trim().toLowerCase() } });
    const passwordOk = await this.secrets.verify(admin?.passwordHash, String(body.password ?? ''));
    // One answer for every failure: wrong email, wrong password, wrong code or disabled account.
    const denied = () => fail('INVALID_CREDENTIALS', 'Wrong email, password or code', undefined, 401);
    if (!admin || !passwordOk || admin.disabled) return denied();
    // ADMIN_REQUIRE_TOTP=false exists for local testing only; config refuses it on mainnet.
    if (this.config.ADMIN_REQUIRE_TOTP && !totpVerify(this.secrets.open(admin.totpSecretEnc), String(body.code ?? ''))) return denied();

    const token = randomToken();
    const session = await this.prisma.adminSession.create({
      data: { adminId: admin.id, tokenHash: sha256Hex(token), ip, expiresAt: new Date(Date.now() + SESSION_MS) },
    });
    await this.prisma.adminUser.update({ where: { id: admin.id }, data: { lastLoginAt: new Date(), ...(this.config.ADMIN_REQUIRE_TOTP ? { totpConfirmed: true } : {}) } });
    return { token, admin: this.identity(admin, session.id), expiresAt: session.expiresAt.getTime() };
  }

  identity = (a: AdminUser, sessionId: string): AdminIdentity => ({ id: a.id, email: a.email, role: a.role, sessionId });

  async authenticate(token: string): Promise<AdminIdentity | null> {
    if (!token) return null;
    const s = await this.prisma.adminSession.findUnique({ where: { tokenHash: sha256Hex(token) }, include: { admin: true } });
    if (!s || s.revokedAt || s.expiresAt < new Date() || s.admin.disabled) return null;
    return this.identity(s.admin, s.id);
  }

  async logout(sessionId: string) {
    await this.prisma.adminSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async disable(adminId: string, disabled: boolean) {
    await this.prisma.adminUser.update({ where: { id: adminId }, data: { disabled } });
    if (disabled) await this.prisma.adminSession.updateMany({ where: { adminId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
