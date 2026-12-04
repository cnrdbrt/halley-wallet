import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { TelegramService } from './telegram.service';

@Controller('telegram')
export class TelegramController {
  constructor(private readonly telegram: TelegramService) {}

  @Post('webhook')
  @HttpCode(200)
  async webhook(
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    if (!this.telegram.webhookSecretOk(secret)) return { ok: true };
    await this.telegram.handleUpdate(body);
    return { ok: true };
  }
}
