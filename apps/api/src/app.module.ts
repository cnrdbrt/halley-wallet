import { Module } from '@nestjs/common';
import { AccountsController } from './accounts/accounts.controller';
import { AdminModule } from './admin/admin.module';
import { AuthController } from './auth/auth.controller';
import { CashController } from './cash/cash.controller';
import { AuthGuard } from './common/auth.guard';
import { FeatureGuard } from './common/feature.guard';
import { IdempotencyInterceptor } from './common/idempotency.interceptor';
import { ConversionsController } from './conversions/conversions.controller';
import { CoreModule } from './core.module';
import { HealthController } from './health.controller';
import { ImportsController } from './imports/imports.controller';
import { MeController } from './me/me.controller';
import { PricingController } from './pricing/pricing.controller';
import { PublicConfigController } from './public.controller';
import { StreamController, StreamGateway } from './stream/stream.gateway';
import { CardsController } from './cards/cards.controller';
import { McpController } from './mcp/mcp.controller';
import { TelegramController } from './telegram/telegram.controller';
import { WithdrawalsController } from './withdrawals/withdrawals.controller';
import { OrchestratorModule } from './orchestrator/orchestrator.module';

@Module({
  imports: [CoreModule, AdminModule, OrchestratorModule],
  controllers: [
    HealthController, PublicConfigController, AuthController, MeController, AccountsController, PricingController,
    ConversionsController, WithdrawalsController, CashController, ImportsController, StreamController, TelegramController, McpController, CardsController,
  ],
  providers: [AuthGuard, FeatureGuard, IdempotencyInterceptor, StreamGateway],
})
export class AppModule {}
