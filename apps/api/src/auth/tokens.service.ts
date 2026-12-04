// Access JWT (15 min) + rotating refresh token (30 d) in an HttpOnly cookie (HALLEY-SPEC §5).
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import { ApiException } from '../common/api-exception';
import { randomToken, sha256Hex } from '../common/crypto';
import { CONFIG, type Config } from '../config';
import { PrismaService } from '../infra/prisma.service';

const REFRESH_COOKIE = 'halley_refresh';
const REFRESH_MS = 30 * 86_400_000;

@Injectable()
export class TokensService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  private setCookie(res: Response, token: string) {
    res.cookie(REFRESH_COOKIE, token, {
      httpOnly: true, secure: this.config.isProd, sameSite: 'lax', path: this.config.COOKIE_PATH, maxAge: REFRESH_MS,
    });
  }

  private access(userId: string, sessionId: string) {
    return this.jwt.signAsync({ sub: userId, sid: sessionId });
  }

  /** Long-lived bearer for MCP / agents. Device label marks it so the user can revoke via sign-out-all. */
  async issueAgent(userId: string, ua: string) {
    const refresh = randomToken();
    const session = await this.prisma.session.create({
      data: {
        userId, refreshHash: sha256Hex(refresh), ip: 'mcp', expiresAt: new Date(Date.now() + 90 * 86_400_000),
        deviceLabel: `mcp-agent ${(ua ?? '').slice(0, 80)}`.trim(),
      },
    });
    const token = await this.jwt.signAsync({ sub: userId, sid: session.id, kind: 'agent' }, { expiresIn: '90d' });
    return { token, expiresAt: session.expiresAt.toISOString(), sessionId: session.id };
  }

  async start(req: Request, res: Response, userId: string): Promise<string> {
    const refresh = randomToken();
    const session = await this.prisma.session.create({
      data: {
        userId, refreshHash: sha256Hex(refresh), ip: req.ip, expiresAt: new Date(Date.now() + REFRESH_MS),
        deviceLabel: (req.headers['user-agent'] ?? '').slice(0, 120) || null,
      },
    });
    this.setCookie(res, refresh);
    return this.access(userId, session.id);
  }

  /** Single-use refresh tokens: each call swaps the stored hash, so a stolen old token is useless. */
  async rotate(req: Request, res: Response): Promise<string> {
    const presented = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    const session = presented ? await this.prisma.session.findUnique({ where: { refreshHash: sha256Hex(presented) } }) : null;
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      res.clearCookie(REFRESH_COOKIE, { path: this.config.COOKIE_PATH });
      throw new ApiException('UNAUTHENTICATED', 'Please log in again', undefined, 401);
    }
    const next = randomToken();
    await this.prisma.session.update({ where: { id: session.id }, data: { refreshHash: sha256Hex(next) } });
    this.setCookie(res, next);
    return this.access(session.userId, session.id);
  }

  async end(req: Request, res: Response) {
    const presented = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    if (presented) {
      await this.prisma.session.updateMany({ where: { refreshHash: sha256Hex(presented), revokedAt: null }, data: { revokedAt: new Date() } });
    }
    res.clearCookie(REFRESH_COOKIE, { path: this.config.COOKIE_PATH });
  }

  async revokeAll(userId: string, exceptSessionId?: string) {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
      data: { revokedAt: new Date() },
    });
  }
}
