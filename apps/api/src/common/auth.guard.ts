import { CanActivate, ExecutionContext, Injectable, createParamDecorator } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../infra/prisma.service';
import { ApiException } from './api-exception';

export interface AuthedUser {
  id: string;
  sessionId: string;
}
type AuthedRequest = Request & { user?: AuthedUser };

const unauthenticated = () => new ApiException('UNAUTHENTICATED', 'Please log in again', undefined, 401);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    let claims: { sub: string; sid: string };
    try {
      claims = await this.jwt.verifyAsync(token, { issuer: 'halley' });
    } catch {
      throw unauthenticated();
    }
    // A valid signature is not enough: logging out, recovery or "sign out other devices"
    // must cut access immediately, not when the 15-minute token happens to expire.
    const session = await this.prisma.session.findUnique({
      where: { id: claims.sid }, select: { revokedAt: true, expiresAt: true, user: { select: { status: true } } },
    });
    if (!session || session.revokedAt || session.expiresAt < new Date()) throw unauthenticated();
    if (session.user.status !== 'ACTIVE') throw new ApiException('ACCOUNT_LOCKED', 'This account is locked — contact support', undefined, 403);
    req.user = { id: claims.sub, sessionId: claims.sid };
    return true;
  }
}

export const CurrentUser = createParamDecorator(
  (_d: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().user as AuthedUser,
);
