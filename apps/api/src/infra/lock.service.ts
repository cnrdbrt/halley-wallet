import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { RedisService } from './redis.service';

const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;

/** Redis mutex. Used to serialise everything that spends from one key (nonces!) or works on one row. */
@Injectable()
export class LockService {
  constructor(private readonly redis: RedisService) {}

  /** Runs `fn` while holding the lock; returns `null` without running it when someone else holds it. */
  async tryWith<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T | null> {
    const token = randomUUID();
    const ok = await this.redis.client.set(`lock:${key}`, token, 'PX', ttlMs, 'NX');
    if (!ok) return null;
    try {
      return await fn();
    } finally {
      await this.redis.client.eval(RELEASE, 1, `lock:${key}`, token);
    }
  }
}
