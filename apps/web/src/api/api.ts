// The one seam between the app and the backend (HALLEY-SPEC §5). `mock` runs the whole
// product in the browser; `http` talks to apps/api. Screens never know which one they have.
import type {
  AccountSummary, ActivityItem, AssetStats, BalanceRow, Beneficiary, CashDepositRequest, CashInstructions,
  CashWithdrawalRequest, Challenge, ChainId, ConversionResult, CryptoSymbol, DepositAddress, FiatCode,
  FiatTransferResult, ImportKind, PublicConfig, ImportPreview, LoginResult, Me, MePatch, Operation, OutboundPreview, PriceMap, Quote,
  QuoteRequest, SecurityInfo, SignupResult, StreamEvent, TelegramLinkStart, TotpSetup, WithdrawalRequest,
  WithdrawalResult, HalleyCard, HalleyCardPan, HalleyCardLoadResult,
} from '@halley/shared';

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public field?: string,
    public status = 400,
  ) {
    super(message);
  }
}

export const errorMessage = (e: unknown, fallback = 'Something went wrong') =>
  e instanceof ApiError ? e.message : fallback;

export interface HalleyApi {
  mode: 'mock' | 'http';

  /** Which network this is and which features are live. No auth needed. */
  config: { get(): Promise<PublicConfig> };

  auth: {
    /** Restore a session at boot (refresh cookie in http mode). */
    restore(): Promise<boolean>;
    signupPassword(b: { userHandle: string; password: string }): Promise<SignupResult>;
    signupTelegramStart(): Promise<TelegramLinkStart>;
    signupTelegramVerify(b: { linkCode: string; code: string }): Promise<SignupResult & { telegramUsername: string }>;
    loginPassword(b: { userHandle: string; password: string }): Promise<LoginResult>;
    loginTelegramSend(b: { telegramUsername: string }): Promise<Challenge>;
    loginTelegramVerify(b: { challengeId: string; code: string }): Promise<LoginResult>;
    twofaVerify(b: { challengeId: string; code: string }): Promise<void>;
    twofaResend(b: { challengeId: string }): Promise<void>;
    recover(b: { recoveryCode: string }): Promise<{ resetToken: string }>;
    recoverPassword(b: { resetToken: string; password: string }): Promise<SignupResult & { userHandle: string }>;
    logout(): Promise<void>;
  };

  me: {
    get(): Promise<Me>;
    patch(p: MePatch): Promise<Me>;
  };

  security: {
    get(): Promise<SecurityInfo>;
    changePassword(b: { password: string }): Promise<void>;
    regenerateRecovery(): Promise<{ recoveryCode: string }>;
    totpSetup(): Promise<TotpSetup>;
    totpEnable(b: { code: string }): Promise<void>;
    telegramLinkStart(): Promise<TelegramLinkStart>;
    telegramLinkVerify(b: { linkCode: string; code: string }): Promise<void>;
    disable2fa(): Promise<void>;
  };

  accounts: {
    list(): Promise<AccountSummary[]>;
    create(b: { name: string }): Promise<AccountSummary>;
    rename(id: string, name: string): Promise<AccountSummary>;
    balances(id: string): Promise<BalanceRow[]>;
    activity(id: string): Promise<ActivityItem[]>;
    depositAddress(id: string, asset: CryptoSymbol, chain: ChainId): Promise<DepositAddress>;
  };

  activity: { get(id: string): Promise<ActivityItem> };
  assets: { stats(symbol: CryptoSymbol): Promise<AssetStats> };
  prices: { get(): Promise<PriceMap> };

  imports: {
    preview(b: { kind: ImportKind; secret: string; name: string }): Promise<ImportPreview>;
    confirm(importId: string): Promise<{ accountId: string }>;
  };

  quotes: { create(b: QuoteRequest): Promise<Quote> };
  conversions: { create(b: { quoteId: string }, idempotencyKey: string): Promise<ConversionResult> };

  withdrawals: {
    /** Reserves the one-time outbound address so Confirm can show it before sending. */
    preview(b: WithdrawalRequest): Promise<OutboundPreview>;
    create(b: WithdrawalRequest, idempotencyKey: string): Promise<WithdrawalResult>;
  };

  cash: {
    instructions(b: { accountId: string; currency: FiatCode; amount: string }): Promise<CashInstructions>;
    deposit(b: CashDepositRequest, idempotencyKey: string): Promise<FiatTransferResult>;
    beneficiaries(currency: FiatCode): Promise<Beneficiary[]>;
    withdraw(b: CashWithdrawalRequest, idempotencyKey: string): Promise<FiatTransferResult>;
  };

  cards: {
    list(accountId: string): Promise<HalleyCard[]>;
    get(id: string): Promise<HalleyCard>;
    issue(b: { accountId: string; bin?: string; type?: 'virtual' | 'physical'; loadUsd?: string }, idempotencyKey: string): Promise<HalleyCard>;
    load(id: string, amountUsd: string, idempotencyKey: string): Promise<HalleyCardLoadResult>;
    unload(id: string, amountUsd: string | undefined, idempotencyKey: string): Promise<{ cardId: string; unloadedUsd: string }>;
    freeze(id: string, idempotencyKey: string): Promise<HalleyCard>;
    unfreeze(id: string, idempotencyKey: string): Promise<HalleyCard>;
    cancel(id: string, idempotencyKey: string): Promise<HalleyCard>;
    pan(id: string): Promise<HalleyCardPan>;
    transactions(id: string): Promise<unknown[]>;
  };

  /** Vita orchestrator: pesos go through Vita Wallet Business, USDT through the house Web3. */
  orchestrator: {
    account(userId: string): Promise<{ balances: { ARS: string; USDT: string }; history: { type: string; asset: string; delta: string; note?: string }[] }>;
    list(userId?: string): Promise<Operation[]>;
    openPayin(b: { userId: string; amount: string; issue?: string }): Promise<Operation>;
    payinReceived(id: string, amount?: string): Promise<Operation>;
    openDeposit(b: { userId: string; amount: string; cuit: string; reference?: string }): Promise<Operation>;
    depositReceived(id: string, b: { amount: string; cuit: string }): Promise<Operation>;
    accredit(id: string, operatorId: string): Promise<Operation>;
    swap(b: { userId: string; from: 'ARS' | 'USDT'; to: 'ARS' | 'USDT'; amount: string }): Promise<Operation>;
    openUsdt(userId: string): Promise<Operation>;
    usdtInbound(b: { identifier: string; amount: string; txid: string }): Promise<Operation>;
    payoutCrypto(b: { userId: string; amount: string; address: string }): Promise<Operation>;
    payoutPesos(b: { userId: string; amount: string; cbu: string; cuit: string; holder: string }): Promise<Operation>;
  };

  stream: { subscribe(cb: (e: StreamEvent) => void): () => void };
}
