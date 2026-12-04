// Fixed transfer fees and crypto withdrawal minimums.
// SEND at 0 bps (see the spread seed) means there is no percentage. It does not mean the transfer is free.
// A transfer charges the fixed amount below. The 10 USD base is already inside the crypto figures.

import { MIN_WITHDRAWAL } from './networks';

export interface FixedFee {
  /** Asset the amount is denominated in. */
  asset: 'USD' | 'ARS';
  /** Null until Slot writes the number. */
  amount: string | null;
}

/**
 * Crypto transfer fee, one flat amount per network, in USD, independent of the transfer size.
 * Each figure already includes the 10 USD base (`USDT_WITHDRAWAL_FEE_USD`). Do not add it again.
 * Slot, 4 Dec 2026: Tron network is 2.30 USD, rounded up to 3, so TRC20 is 13.
 * BNB and Solana networks are 1 USD each, so both are 11. Operations run on Tron only.
 */
export const CRYPTO_NETWORK_TRANSFER_FEE = {
  TRC20: { asset: 'USD', amount: '13' },
  BNB: { asset: 'USD', amount: '11' },
  SOL: { asset: 'USD', amount: '11' },
} as const satisfies Record<string, FixedFee>;

/**
 * Peso transfer fee. One flat amount in ARS, whatever the size of the transfer.
 * Slot set this at 400 ARS on 4 Dec 2026.
 */
export const ARS_TRANSFER_FEE = { asset: 'ARS', amount: '400' } as const satisfies FixedFee;

/**
 * Base of an external USDT withdrawal, in USD. Already included in `CRYPTO_NETWORK_TRANSFER_FEE`
 * (13 on TRC20, 11 on BNB and SOL). Not an extra charge on top of those totals.
 */
export const USDT_WITHDRAWAL_FEE_USD = '10';

/**
 * Smallest crypto withdrawal that is accepted. Already defined in networks.ts.
 * USDT at 1 matches the minimum shown on the PumaPay withdrawal screen.
 */
export const CRYPTO_WITHDRAWAL_MINIMUM = MIN_WITHDRAWAL;
