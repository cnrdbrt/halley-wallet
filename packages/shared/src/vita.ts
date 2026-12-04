// Vita Orchestrator (pumatex) — collection wallets and the ARS → USDT (TRC20) rule.
// The live assignment still happens on the orchestrator. This picker mirrors it so the
// CVU we show before the payin exists is the wallet with the lowest monthly volume.

import type { ChainId } from './catalog';

export const VITA_PROVIDER = 'vita' as const;
/** A collection wallet converts ARS to USDT only once it reaches this balance. */
export const VITA_HOLD_ARS = 50_000;
/** Monthly cap per collection wallet. New payins go to the wallet with the most room under this cap. */
export const VITA_MONTHLY_LIMIT_USD = 2_500;
/** How many collection wallets the orchestrator is sized for. The live set comes from the API. */
export const VITA_COLLECTION_WALLETS = 20;
export const VITA_USDT_ASSET = 'USDT' as const;
export const VITA_USDT_NETWORK = 'TRC20' as const;
export const VITA_USDT_CHAIN: ChainId = 'tron';

export interface VitaCollectionWallet {
  id: string;
  name?: string;
  cvu?: string;
  alias?: string;
  monthly_limit_usd?: number;
  /** Preferred volume field from GET /api/wallets. */
  monthly_volume_usd?: number;
  /** Present on the wallet object returned by POST /api/payins. */
  current_month_volume_usd?: number;
  available_usd?: number;
  ars_balance?: number;
}

export function vitaVolumeUsd(w: VitaCollectionWallet): number {
  const n = w.monthly_volume_usd ?? w.current_month_volume_usd ?? 0;
  return Number.isFinite(n) ? n : 0;
}

export function vitaLimitUsd(w: VitaCollectionWallet): number {
  const n = w.monthly_limit_usd ?? VITA_MONTHLY_LIMIT_USD;
  return Number.isFinite(n) && n > 0 ? n : VITA_MONTHLY_LIMIT_USD;
}

/** Lowest monthly volume, skipping wallets already at the USD cap or with no remaining capacity. */
export function pickVitaWallet<T extends VitaCollectionWallet>(wallets: readonly T[]): T | null {
  const eligible = wallets.filter((w) => {
    if (!w.id) return false;
    if (vitaVolumeUsd(w) >= vitaLimitUsd(w)) return false;
    if (w.available_usd != null && !(w.available_usd > 0)) return false;
    return true;
  });
  eligible.sort((a, b) => vitaVolumeUsd(a) - vitaVolumeUsd(b) || a.id.localeCompare(b.id));
  return eligible[0] ?? null;
}

export function vitaReadyToSwap(arsBalance: number): boolean {
  return Number.isFinite(arsBalance) && arsBalance >= VITA_HOLD_ARS;
}
