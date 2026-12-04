// Standalone worker process: the same services as the API, no HTTP. Run the API with
// RUN_WORKERS=false and start this alongside it to keep chain I/O off the request path.
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { CoreModule } from './core.module';

async function main() {
  process.env.RUN_WORKERS = 'true';
  const app = await NestFactory.createApplicationContext(CoreModule, { logger: ['error', 'warn', 'log'] });
  app.enableShutdownHooks();
  new Logger('Halley').log(`Worker running (MODE=${process.env.MODE ?? 'mock'})`);
}

void main();
