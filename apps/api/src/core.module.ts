import { Module } from '@nestjs/common';
import { AccountsService } from './accounts/accounts.service';
import { ActivityService } from './accounts/activity.service';
import { AuthService } from './auth/auth.service';
import { PasskeysService } from './auth/passkeys.service';
import { SecretsService } from './auth/secrets.service';
import { TokensService } from './auth/tokens.service';
import { CashService } from './cash/cash.service';
import { ChainsService } from './chains/chains.service';
import { HdService } from './chains/hd.service';
import { SignerClient } from './chains/signer.client';
import { DemoSeedService } from './demo/demo-seed.service';
import { DepositsService } from './deposits/deposits.service';
import { SolvencyService } from './deposits/solvency.service';
import { InfraModule } from './infra/infra.module';
import { LockService } from './infra/lock.service';
import { SettlementService } from './jobs/settlement.service';
import { LedgerService } from './ledger/ledger.service';
import { PricingService } from './pricing/pricing.service';
import { SettingsService } from './settings/settings.service';
import { WithdrawalsService } from './withdrawals/withdrawals.service';
import { TelegramService } from './telegram/telegram.service';
import { TelegramWalletBot } from './telegram/telegram.wallet';
import { ConversionsService } from './conversions/conversions.service';
import { CardsService } from './cards/cards.service';

const services = [
  LockService, SettingsService, LedgerService, PricingService, SignerClient, ChainsService, HdService, ActivityService,
  AccountsService, DemoSeedService, SecretsService, TokensService, TelegramService, TelegramWalletBot, ConversionsService,
  AuthService, PasskeysService, SettlementService, WithdrawalsService, CashService, DepositsService, SolvencyService, CardsService,
];

/** Everything that is not HTTP: shared by the API (main.ts) and the standalone worker (worker.ts). */
@Module({ imports: [InfraModule], providers: services, exports: services })
export class CoreModule {}
