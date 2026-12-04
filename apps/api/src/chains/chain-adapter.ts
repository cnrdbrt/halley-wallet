// Chain adapter contract (HALLEY-SPEC §6.3). One implementation per chain for real networks,
// plus MockChainAdapter. Adapters never hold keys: every signature comes from apps/signer,
// which independently checks the transaction against the stated intent.
import type { ChainId, CryptoSymbol, KeyRole, NetworkInfo } from '@halley/shared';

export interface KeyRef {
  role: KeyRole;
  index: number;
  address: string;
}
export type Destination = { kind: 'external'; address: string } | { kind: 'own'; role: KeyRole; index: number; address: string };

export type TxStatus = 'pending' | 'confirmed' | 'failed';

export interface DepositEvent {
  /** Unique per (address, asset). Balance-based detection uses a synthetic id. */
  txid: string;
  asset: CryptoSymbol;
  /** Decimal string in asset units. */
  amount: string;
  fromAddress?: string;
  /** False when the id is synthetic, so the UI shows no explorer link. */
  hasTx: boolean;
}

/**
 * A transaction that is built and signed but not yet broadcast. The caller persists `txid`
 * first and broadcasts second, so a crash in between can never cause a second payment:
 * re-broadcasting the same signed transaction is idempotent on every chain.
 */
export interface PreparedTx {
  txid: string;
  broadcast(): Promise<void>;
}

export interface TransferArgs {
  from: KeyRef;
  to: Destination;
  asset: CryptoSymbol;
  amount: string;
  /** Withdrawal / deposit id, recorded by the signer. */
  ref: string;
  /** Solana only: native coin sent along with a token transfer to one of our own addresses. */
  gasTopUp?: string;
}

export interface ChainAdapter {
  chain: ChainId;
  net: NetworkInfo | null;
  supports(asset: CryptoSymbol): boolean;
  derive(role: KeyRole, index: number): Promise<string>;
  validateAddress(addr: string): boolean;
  getBalance(address: string, asset: CryptoSymbol): Promise<string>;
  /** Native coin a fresh address must hold to send `asset` once (and still be swept clean afterwards). */
  gasFor(asset: CryptoSymbol, toAddress?: string): Promise<string>;
  /** True when the token transfer and its gas top-up travel in one transaction (Solana). */
  fundsGasInline: boolean;
  prepareTransfer(args: TransferArgs): Promise<PreparedTx>;
  /** Everything the address holds in native coin, minus the fee, back to the hot wallet. Null when not worth it. */
  prepareReclaim(from: KeyRef, hot: KeyRef, ref: string): Promise<PreparedTx | null>;
  txStatus(txid: string): Promise<TxStatus>;
  /** New deposits since `cursor`. Must not report transfers that came from `hotAddress` (gas top-ups). */
  scanDeposits(address: string, cursor: string | null, hotAddress: string): Promise<{ events: DepositEvent[]; cursor: string }>;
  /**
   * Balance-based scanners only: fold a movement WE made on the address (gas top-up = +, sweep = −)
   * into the cursor, so it is never mistaken for — and never hides — a user deposit.
   */
  adjustCursor?(cursor: string | null, deltas: Partial<Record<CryptoSymbol, string>>): string;
  /** Native coin burned by one of our own confirmed transactions (balance-based scanners need it). */
  txFee?(txid: string): Promise<string>;
  explorerTx(txid: string): string;
  etaText(): string;
}
