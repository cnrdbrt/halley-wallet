// API contract (HALLEY-SPEC §5). Amounts are decimal strings. No fee fields, ever (§3.4).
import { z } from 'zod';
import type { AccentId, AssetKind, AssetSort, AssetSymbol, ChainId, CryptoSymbol, FiatCode, ThemeId } from './catalog';
import type { Amount } from './money';
import type { BeneficiaryDetails, RailId } from './rails';

export interface ApiErrorBody {
  error: { code: string; message: string; field?: string };
}

// ---- Auth (§5.1) ----
export type AuthMethod = 'PASSWORD' | 'TELEGRAM' | 'PASSKEY';
export type TwofaMethod = 'TOTP' | 'TELEGRAM';

/** 6–20 chars, unique per user. Resolves the "login needs a handle" delta (Appendix C). */
export const userHandleSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_.]{6,20}$/, 'Use 6–20 letters, numbers, dots or underscores');
export const passwordSchema = z.string().min(8, 'Use at least 8 characters').max(200);
export const otpSchema = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code');

export interface SignupResult {
  recoveryCode: string;
}
export interface TelegramLinkStart {
  linkCode: string;
  deepLink: string;
  /** Bot username without @ — for copy/UI. */
  botUsername?: string;
}
/** PumaPay-style bot flow: web polls until the bot confirms the deep-link session. */
export type TelegramLinkStatus =
  | { status: 'pending' }
  | { status: 'ready'; confirmToken: string; telegramUsername: string }
  | { status: 'expired' };
export type LoginResult =
  | { twofaRequired: false }
  | { twofaRequired: true; challengeId: string; twofaMethod: TwofaMethod };
export interface Challenge {
  challengeId: string;
}

/** WebAuthn JSON options/responses are opaque to the UI — the browser libs own the shape. */
export type PasskeyOptions = Record<string, unknown>;
export type PasskeyResponse = Record<string, unknown>;

export interface PasskeyInfo {
  id: string;
  deviceLabel: string | null;
  createdAt: number;
  lastUsedAt: number | null;
}

// ---- Profile & security (§5.2) ----
export interface Me {
  id: string;
  userHandle: string | null;
  authMethod: AuthMethod;
  telegramUsername: string | null;
  displayCurrency: FiatCode;
  theme: ThemeId;
  accent: AccentId;
  hideBalances: boolean;
  hiddenAssets: AssetSymbol[];
  assetSort: AssetSort;
  kycTier: number;
}
export type MePatch = Partial<
  Pick<Me, 'displayCurrency' | 'theme' | 'accent' | 'hideBalances' | 'hiddenAssets' | 'assetSort'>
>;

export interface SessionInfo {
  id: string;
  deviceLabel: string | null;
  createdAt: number;
  current: boolean;
}
export interface SecurityInfo {
  authMethod: AuthMethod;
  twofaMethod: TwofaMethod | null;
  telegramLinked: boolean;
  passkeys: PasskeyInfo[];
  sessions: SessionInfo[];
}
export interface TotpSetup {
  secret: string;
  otpauthUrl: string;
}

// ---- Accounts, balances, activity (§5.3) ----
export type AccountKind = 'MAIN' | 'SUB' | 'IMPORTED';
export interface AccountSummary {
  id: string;
  name: string;
  kind: AccountKind;
  /** Total in USD; the client converts to the display currency with `/prices`. */
  totalUsd: Amount;
}

export interface BalanceRow {
  asset: AssetSymbol;
  kind: AssetKind;
  amount: Amount;
  /** USD mid price. */
  price: Amount;
  change24h: number;
  valueUsd: Amount;
}

/** USD mid price per asset, fiat included (USD = 1). */
export type PriceMap = Record<AssetSymbol, Amount>;

export type ActivityType = 'DEPOSIT' | 'WITHDRAWAL' | 'CONVERSION' | 'FIAT_IN' | 'FIAT_OUT' | 'IMPORT' | 'CARD';
export type ActivityStatus = 'PENDING' | 'DONE' | 'FAILED';

export interface ActivityDetail {
  accountName: string;
  chain?: ChainId;
  toAddress?: string;
  fromAddress?: string;
  /** True when `fromAddress` is a one-time outbound address (§3.5). */
  fromIsOneTime?: boolean;
  txid?: string;
  explorerUrl?: string;
  explorerName?: string;
  method?: string;
  rate?: string;
  reference?: string;
}

export interface ActivityItem {
  id: string;
  accountId: string;
  type: ActivityType;
  title: string;
  sub: string;
  amount: Amount;
  asset: AssetSymbol;
  /** +1 money in, −1 money out. */
  direction: 1 | -1;
  status: ActivityStatus;
  ts: number;
  detail: ActivityDetail;
}

export interface DepositAddress {
  address: string;
  chain: ChainId;
  standard: string;
  note: string;
}

export interface AssetStats {
  symbol: CryptoSymbol;
  price: Amount;
  change24h: number;
  change7d: number;
  range24h: { low: Amount; high: Amount };
  marketCap: Amount;
  sparkline7d: number[];
  chains: ChainId[];
}

// ---- Imports (§5.4) ----
export type ImportKind = 'MNEMONIC' | 'PRIVATE_KEY';
export const importPreviewSchema = z.object({
  kind: z.enum(['MNEMONIC', 'PRIVATE_KEY']),
  secret: z.string().min(1).max(4000),
  name: z.string().trim().max(40),
});
export interface ImportFound {
  chain: ChainId;
  address: string;
  asset: CryptoSymbol;
  amount: Amount;
}
export interface ImportPreview {
  importId: string;
  found: ImportFound[];
}

// ---- Conversions (§5.5) ----
export const quoteRequestSchema = z.object({
  accountId: z.string(),
  fromAsset: z.string(),
  toAsset: z.string(),
  amountIn: z.string().regex(/^\d+(\.\d+)?$/),
});
export interface QuoteRequest {
  accountId: string;
  fromAsset: AssetSymbol;
  toAsset: AssetSymbol;
  amountIn: Amount;
}
export interface Quote {
  quoteId: string;
  fromAsset: AssetSymbol;
  toAsset: AssetSymbol;
  amountIn: Amount;
  rate: Amount;
  amountOut: Amount;
  expiresAt: number;
}
export interface ConversionResult {
  conversionId: string;
  activityId: string;
}

// ---- On-chain send (§5.6) ----
export interface WithdrawalRequest {
  accountId: string;
  asset: CryptoSymbol;
  chain: ChainId;
  toAddress: string;
  amount: Amount;
}
export type WithdrawalStatus =
  | 'REQUESTED' | 'RISK_CHECKED' | 'APPROVED' | 'ADDRESS_ASSIGNED' | 'GAS_FUNDED'
  | 'BROADCAST' | 'CONFIRMED' | 'FAILED' | 'REFUNDED';
export interface WithdrawalResult {
  id: string;
  status: WithdrawalStatus;
  /** The one-time address this transfer leaves from. */
  fromAddress: string;
  etaText: string;
  activityId: string;
}
export interface OutboundPreview {
  fromAddress: string;
  etaText: string;
}

// ---- Cash (§5.7) ----
export interface CashInstructions {
  rail: string;
  fields: { label: string; value: string }[];
  reference: string;
  timing: string;
  minAmount: Amount;
}
export interface CashDepositRequest {
  accountId: string;
  currency: FiatCode;
  amount: Amount;
}
export interface FiatTransferResult {
  fiatTransferId: string;
  reference: string;
  status: 'PENDING' | 'MATCHED' | 'SETTLED' | 'RETURNED' | 'FAILED';
  etaText: string;
  activityId: string;
}
export interface Beneficiary {
  id: string;
  currency: FiatCode;
  rail: RailId;
  holderName: string;
  details: BeneficiaryDetails;
  verified: boolean;
}
export interface CashWithdrawalRequest {
  accountId: string;
  currency: FiatCode;
  amount: Amount;
  beneficiaryId?: string;
  beneficiary?: BeneficiaryDetails;
  save: boolean;
}

// ---- Public config ----
export interface PublicConfig {
  mode: 'mock' | 'testnet' | 'mainnet';
  /** Cash rails and wallet imports are only live where their real integrations exist. */
  features: {
    cash: boolean;
    imports: boolean;
    telegram: boolean;
    cards: boolean;
    /** WebAuthn passkeys (platform / security key). */
    passkeys: boolean;
  };
  cards?: {
    provider: 'cryptocardium' | 'mock';
    issueVirtualUsd: string;
    loadFeeBps: number;
    topupMinUsd: number;
    bins: { bin: string; name: string; brand: 'visa' | 'mastercard'; type: 'virtual' | 'physical'; bestFor: string }[];
  };
  telegramBot?: string;
  adminTotp?: boolean;
  assets: Record<CryptoSymbol, { chains: ChainId[]; minDeposit: Amount; minWithdrawal: Amount }>;
  networks: Partial<Record<ChainId, { label: string; explorerName: string }>> | null;
}

// ---- Realtime (§5.8) ----
export type StreamEvent =
  | { type: 'balance.updated'; accountId: string }
  | { type: 'activity.created'; accountId: string; activityId: string }
  | { type: 'withdrawal.status'; id: string; status: WithdrawalStatus }
  | { type: 'fiat.status'; id: string; status: FiatTransferResult['status'] }
  | { type: 'card.updated'; accountId: string; cardId: string }
  | { type: 'price.tick' };

/** Halley card (provider-opaque). PAN/CVV never stored — only via revealPan. */
export type HalleyCardStatus = 'active' | 'frozen' | 'cancelled';
export interface HalleyCard {
  id: string;
  accountId: string;
  last4: string;
  bin: string;
  brand: 'visa' | 'mastercard';
  type: 'virtual' | 'physical';
  status: HalleyCardStatus;
  balanceUsd: string;
  applePay: 'ready' | 'pending' | 'unsupported' | null;
  googlePay: 'ready' | 'pending' | 'unsupported' | null;
  createdAt: number;
}
export interface HalleyCardPan {
  pan: string;
  cvv: string;
  expiresAt: string;
  auditId: string;
}
export interface HalleyCardLoadResult {
  cardId: string;
  loadedUsd: string;
  chargedUsd: string;
  newCardBalanceUsd: string;
}
export interface HalleyCardTx {
  id: string;
  status?: string;
  amountUsd?: string;
  merchant?: string;
  createdAt?: string;
}
