import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { Observable, from, of, switchMap, tap, catchError, throwError } from 'rxjs';
import { RedisService } from '../infra/redis.service';
import { ApiException } from './api-exception';
import type { AuthedUser } from './auth.guard';

const DAY = 86_400;

/**
 * `Idempotency-Key` on every money-moving endpoint (HALLEY-SPEC §3.10). The first request
 * takes a lock and stores its response for 24 h; replays get the stored response and a
 * request that is still in flight gets 409.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly redis: RedisService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthedUser; idempotencyKey?: string }>();
    const key = req.header('Idempotency-Key');
    if (!key || key.length > 128) throw new ApiException('IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required', undefined, 400);

    const redisKey = `idem:${req.user?.id ?? 'anon'}:${req.method}:${req.path}:${key}`;
    req.idempotencyKey = `${req.user?.id ?? 'anon'}:${key}`;

    return from(this.redis.client.set(redisKey, '"__pending__"', 'EX', DAY, 'NX')).pipe(
      switchMap((locked) => {
        if (!locked) {
          return from(this.redis.getJson<unknown>(redisKey)).pipe(
            switchMap((stored) => {
              if (stored === '__pending__' || stored === null) {
                return throwError(() => new ApiException('REQUEST_IN_PROGRESS', 'That request is still being processed', undefined, 409));
              }
              return of(stored);
            }),
          );
        }
        return next.handle().pipe(
          tap((body) => void this.redis.setJson(redisKey, body ?? {}, DAY)),
          catchError((e) => from(this.redis.client.del(redisKey)).pipe(switchMap(() => throwError(() => e)))),
        );
      }),
    );
  }
}

export const idempotencyKeyOf = (req: Request) => (req as Request & { idempotencyKey?: string }).idempotencyKey;
