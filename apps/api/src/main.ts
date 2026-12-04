import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap';
import { CONFIG, type Config } from './config';

async function main() {
  const app = await createApp();
  const config = app.get<Config>(CONFIG);
  await app.listen(config.PORT);
  new Logger('Halley').log(`API listening on http://localhost:${config.PORT} (MODE=${config.MODE})`);
}

void main();
