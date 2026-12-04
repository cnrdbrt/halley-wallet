// Fixed transfer fees and crypto withdrawal minimums.
// SEND at 0 bps (see the spread seed) means there is no percentage. It does not mean the transfer is free.
// A transfer charges the fixed amount below. Null means Slot has not set the figure: do not guess one.

import { MIN_WITHDRAWAL } from './networks';

export interface FixedFee {
  /** Asset the amount is denominated in. */
  asset: 'USDT' | 'ARS';
  /** Null until Slot writes the number. */
  amount: string | null;
}

/**
 * Crypto transfer fee, one flat amount per network, independent of the size of the transfer.
 * Nothing discussed so far is this tariff: the 2 USDT TRC20 figure was Binance and OKX on 3 Dec 2026,
 * and the 10 USD figure is the withdrawal fee below, not a per-network price. Slot fills `amount`.
 */
export const CRYPTO_NETWORK_TRANSFER_FEE = {
  TRC20: { asset: 'USDT', amount: null },
  ERC20: { asset: 'USDT', amount: null },
  BEP20: { asset: 'USDT', amount: null },
  SPL: { asset: 'USDT', amount: null },
} as const satisfies Record<string, FixedFee>;

/**
 * Peso transfer fee. One flat amount in ARS, whatever the size of the transfer.
 * No figure was set in seeds, configs, or the Vita Wallet screens we read. Slot fills `amount`.
 */
export const ARS_TRANSFER_FEE = { asset: 'ARS', amount: null } as const satisfies FixedFee;

/**
 * Platform fee on an external USDT withdrawal, in USD, on top of the network transfer fee.
 * The caller set this at 10 USD on 4 Dec 2026.
 */
export const USDT_WITHDRAWAL_FEE_USD = '10';

/**
 * Smallest crypto withdrawal that is accepted. Already defined in networks.ts.
 * USDT at 1 matches the minimum shown on the PumaPay withdrawal screen.
 */
export const CRYPTO_WITHDRAWAL_MINIMUM = MIN_WITHDRAWAL;
