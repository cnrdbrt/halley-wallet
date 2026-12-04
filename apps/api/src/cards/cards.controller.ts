import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { AuthGuard, CurrentUser, type AuthedUser } from '../common/auth.guard';
import { FeatureGuard, RequireFeature } from '../common/feature.guard';
import { IdempotencyInterceptor, idempotencyKeyOf } from '../common/idempotency.interceptor';
import { zBody } from '../common/zod.pipe';
import { CardsService } from './cards.service';

const issueBody = z.object({
  accountId: z.string().min(1),
  bin: z.string().regex(/^\d{6}$/).optional(),
  type: z.enum(['virtual', 'physical']).optional(),
  loadUsd: z.string().optional(),
});
const loadBody = z.object({ amountUsd: z.string().min(1) });
const unloadBody = z.object({ amountUsd: z.string().optional() });

@Controller('cards')
export class CardsController {
  constructor(private readonly cards: CardsService) {}

  @Post('webhooks/cryptocardium')
  @HttpCode(200)
  async webhook(
    @Req() req: Request & { rawBody?: string },
    @Headers('cryptocardium-signature') sig: string | undefined,
    @Headers('cryptocardium-event-id') eventId: string | undefined,
  ) {
    const raw = req.rawBody
      ?? (Buffer.isBuffer(req.body) ? req.body.toString('utf8') : typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));
    return this.cards.ingestWebhook(raw, sig, eventId);
  }

  @UseGuards(AuthGuard, FeatureGuard)
  @RequireFeature('cards')
  @Get()
  list(@CurrentUser() me: AuthedUser, @Query('accountId') accountId: string) {
    return this.cards.list(me.id, accountId);
  }

  @UseGuards(AuthGuard, FeatureGuard)
  @RequireFeature('cards')
  @Get(':id/pan')
  pan(@CurrentUser() me: AuthedUser, @Param('id') id: string) {
    return this.cards.pan(me.id, id);
  }

  @UseGuards(AuthGuard, FeatureGuard)
  @RequireFeature('cards')
  @Get(':id/transactions')
  tx(@CurrentUser() me: AuthedUser, @Param('id') id: string) {
    return this.cards.transactions(me.id, id);
  }

  @UseGuards(AuthGuard, FeatureGuard)
  @RequireFeature('cards')
  @Get(':id')
  get(@CurrentUser() me: AuthedUser, @Param('id') id: string) {
    return this.cards.get(me.id, id);
  }

  @UseGuards(AuthGuard, FeatureGuard)
  @RequireFeature('cards')
  @UseInterceptors(IdempotencyInterceptor)
  @HttpCode(200)
  @Post()
  issue(@CurrentUser() me: AuthedUser, @Req() req: Request, @Body(zBody(issueBody)) body: z.infer<typeof issueBody>) {
    return this.cards.issue(me.id, body, idempotencyKeyOf(req) ?? randomUUID() ?? crypto.randomUUID());
  }

  @UseGuards(AuthGuard, FeatureGuard)
  @RequireFeature('cards')
  @UseInterceptors(IdempotencyInterceptor)
  @HttpCode(200)
  @Post(':id/load')
  load(@CurrentUser() me: AuthedUser, @Req() req: Request, @Param('id') id: string, @Body(zBody(loadBody)) body: z.infer<typeof loadBody>) {
    return this.cards.load(me.id, id, body.amountUsd, idempotencyKeyOf(req) ?? randomUUID());
  }

  @UseGuards(AuthGuard, FeatureGuard)
  @RequireFeature('cards')
  @UseInterceptors(IdempotencyInterceptor)
  @HttpCode(200)
  @Post(':id/unload')
  unload(@CurrentUser() me: AuthedUser, @Req() req: Request, @Param('id') id: string, @Body(zBody(unloadBody)) body: z.infer<typeof unloadBody>) {
    return this.cards.unload(me.id, id, body.amountUsd, idempotencyKeyOf(req) ?? randomUUID());
  }

  @UseGuards(AuthGuard, FeatureGuard)
  @RequireFeature('cards')
  @UseInterceptors(IdempotencyInterceptor)
  @HttpCode(200)
  @Post(':id/freeze')
  freeze(@CurrentUser() me: AuthedUser, @Req() req: Request, @Param('id') id: string) {
    return this.cards.freeze(me.id, id, true, idempotencyKeyOf(req) ?? randomUUID());
  }

  @UseGuards(AuthGuard, FeatureGuard)
  @RequireFeature('cards')
  @UseInterceptors(IdempotencyInterceptor)
  @HttpCode(200)
  @Post(':id/unfreeze')
  unfreeze(@CurrentUser() me: AuthedUser, @Req() req: Request, @Param('id') id: string) {
    return this.cards.freeze(me.id, id, false, idempotencyKeyOf(req) ?? randomUUID());
  }

  @UseGuards(AuthGuard, FeatureGuard)
  @RequireFeature('cards')
  @UseInterceptors(IdempotencyInterceptor)
  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@CurrentUser() me: AuthedUser, @Req() req: Request, @Param('id') id: string) {
    return this.cards.cancel(me.id, id, idempotencyKeyOf(req) ?? randomUUID());
  }
}
