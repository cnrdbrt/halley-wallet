import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { CONFIG, loadConfig, type Config } from '../config';
import { EventsService } from './events.service';
import { PrismaService } from './prisma.service';
import { RedisService } from './redis.service';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [CONFIG],
      extraProviders: [{ provide: CONFIG, useFactory: loadConfig }],
      useFactory: (c: Config) => ({ secret: c.JWT_SECRET, signOptions: { expiresIn: '15m', issuer: 'halley' } }),
    }),
  ],
  providers: [{ provide: CONFIG, useFactory: loadConfig }, PrismaService, RedisService, EventsService],
  exports: [CONFIG, PrismaService, RedisService, EventsService, JwtModule],
})
export class InfraModule {}
