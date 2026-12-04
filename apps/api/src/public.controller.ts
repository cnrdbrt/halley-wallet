import { Controller, Get, Inject } from '@nestjs/common';
import { CRYPTO_SYMBOLS, MIN_DEPOSIT, MIN_WITHDRAWAL, VITA_COLLECTION_WALLETS, VITA_HOLD_ARS, VITA_MONTHLY_LIMIT_USD, VITA_USDT_NETWORK } from '@halley/shared';
import { CCM_BINS, ISSUE_VIRTUAL_USD, LOAD_FEE_BPS, TOPUP_MIN_USD } from './cards/catalog';
import { ChainsService } from './chains/chains.service';
import { CONFIG, type Config } from './config';

/** What the client needs to know before login: which network this is and which features are live. */
@Controller('config')
export class PublicConfigController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly chains: ChainsService,
  ) {}

  @Get()
  get() {
    return {
      mode: this.config.MODE,
      features: this.config.features,
      vita: this.config.vitaEnabled ? {
        provider: 'vita' as const,
        holdArs: VITA_HOLD_ARS,
        monthlyLimitUsd: VITA_MONTHLY_LIMIT_USD,
        usdtNetwork: VITA_USDT_NETWORK,
        collectionWallets: VITA_COLLECTION_WALLETS,
      } : undefined,
      cards: this.config.features.cards ? {
        provider: this.config.CRYPTOCARDIUM_API_KEY ? 'cryptocardium' : 'mock',
        issueVirtualUsd: ISSUE_VIRTUAL_USD,
        loadFeeBps: LOAD_FEE_BPS,
        topupMinUsd: TOPUP_MIN_USD,
        bins: CCM_BINS.map((b) => ({ ...b })),
      } : undefined,
      telegramBot: this.config.TELEGRAM_BOT_USERNAME.replace(/^@/, ''),
      adminTotp: this.config.ADMIN_REQUIRE_TOTP,
      assets: Object.fromEntries(CRYPTO_SYMBOLS.map((a) => [a, {
        chains: this.chains.chainsFor(a),
        minDeposit: this.config.isMock ? '0' : MIN_DEPOSIT[a],
        minWithdrawal: this.config.isMock ? '0' : MIN_WITHDRAWAL[a],
      }])),
      networks: this.config.networks
        ? Object.fromEntries(Object.values(this.config.networks).map((n) => [n.chain, { label: n.label, explorerName: n.explorerName }]))
        : null,
    };
  }
}
