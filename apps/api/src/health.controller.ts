import { Controller, Get, Inject } from '@nestjs/common';
import { CONFIG, type Config } from './config';
import { PrismaService } from './infra/prisma.service';
import { RedisService } from './infra/redis.service';

@Controller('health')
export class HealthController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;
    await this.redis.client.ping();
    return { ok: true, mode: this.config.MODE };
  }
}
