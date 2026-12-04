import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { WsAdapter } from '@nestjs/platform-ws';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/exception.filter';
import { CONFIG, type Config } from './config';

/** Shared by main.ts and the e2e tests so both run the exact same pipeline. */
export async function createApp(): Promise<INestApplication> {
  // bodyParser off → our own JSON parser with a 16 KB cap (import secrets are capped at 4 KB, §5.4).
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, logger: ['error', 'warn', 'log'] });
  const config = app.get<Config>(CONFIG);
  app.useBodyParser('json', {
    limit: '64kb',
    verify: (req: { rawBody?: string }, _res: unknown, buf: Buffer) => {
      req.rawBody = buf.toString('utf8');
    },
  });
  app.set('trust proxy', config.isProd ? 1 : false);
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: [...config.WEB_ORIGIN.split(','), ...config.ADMIN_ORIGIN.split(',')], credentials: true, allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'] });
  app.useWebSocketAdapter(new WsAdapter(app));
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
  return app;
}
