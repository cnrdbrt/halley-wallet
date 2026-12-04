import {
  CallHandler, CanActivate, ExecutionContext, Injectable, NestInterceptor, SetMetadata, createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AdminRole, Prisma } from '@prisma/client';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../infra/prisma.service';
import { AdminAuthService, type AdminIdentity } from './admin-auth.service';

type AdminRequest = Request & { admin?: AdminIdentity };

/** Roles allowed to call a handler. Every authenticated role may read (GET) unless a handler says otherwise. */
export const Roles = (...roles: AdminRole[]) => SetMetadata('adminRoles', roles);
export const CurrentAdmin = createParamDecorator((_d: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AdminRequest>().admin as AdminIdentity);

const allowList = () => (process.env.ADMIN_IP_ALLOWLIST ?? '').split(',').map((s) => s.trim()).filter(Boolean);

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly auth: AdminAuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AdminRequest>();
    const ips = allowList();
    if (ips.length && !ips.includes(req.ip ?? '')) throw new ApiException('FORBIDDEN', 'This network is not allowed to reach the console', undefined, 403);

    const header = req.headers.authorization ?? '';
    const admin = await this.auth.authenticate(header.startsWith('Bearer ') ? header.slice(7) : '');
    if (!admin) throw new ApiException('UNAUTHENTICATED', 'Please sign in again', undefined, 401);
    req.admin = admin;

    const roles = this.reflector.getAllAndOverride<AdminRole[] | undefined>('adminRoles', [ctx.getHandler(), ctx.getClass()]);
    const needed = roles ?? (req.method === 'GET' ? null : (['OWNER'] as AdminRole[])); // writes are OWNER-only unless opened up explicitly
    if (needed && !needed.includes(admin.role)) throw new ApiException('FORBIDDEN', `Your role (${admin.role}) can’t do that`, undefined, 403);
    return true;
  }
}

const SECRET_FIELDS = new Set(['password', 'code', 'token', 'secret', 'totpSecret']);
const scrub = (v: unknown): unknown =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_FIELDS.has(k) ? '[redacted]' : scrub(x)]))
    : v;

/** Every admin mutation — successful or not — lands in the append-only audit log (§8.9). */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<AdminRequest>();
    if (req.method === 'GET') return next.handle();
    const write = (outcome: string) =>
      void this.prisma.auditLog.create({
        data: {
          adminId: req.admin?.id, action: `${req.method} ${(req.route as { path?: string } | undefined)?.path ?? req.path}`,
          target: (req.params as Record<string, string>).id ?? null, ip: req.ip,
          after: { outcome, body: scrub(req.body) } as Prisma.InputJsonValue,
        },
      }).catch(() => undefined);
    return next.handle().pipe(tap({ next: () => write('ok'), error: (e: { code?: string; message?: string }) => write(`error: ${e.code ?? e.message ?? 'unknown'}`) }));
  }
}
