import { CHAINS, fmtFiatWithCode, isFiat, type ActivityItem } from '@halley/shared';

export const ACTIVITY_ICON: Record<ActivityItem['type'], (dir: 1 | -1) => string> = {
  DEPOSIT: () => '↓', FIAT_IN: () => '↓', IMPORT: () => '↓', WITHDRAWAL: () => '↑', FIAT_OUT: () => '↑', CONVERSION: () => '⇄', CARD: () => '▭',
};

export const STATUS_LABEL = { PENDING: 'Pending', DONE: 'Done', FAILED: 'Failed' } as const;
export const statusColor = (s: ActivityItem['status']) =>
  s === 'FAILED' ? 'var(--down)' : s === 'PENDING' ? 'var(--warn)' : 'var(--mute)';

/** "+2,000 USDT", "−500 USDT", "+$1,000.00 USD". Imports show their swept value; empty sweeps show nothing. */
export function activityAmount(a: ActivityItem, money: (usd: number) => string): string {
  const sign = a.direction > 0 ? '+' : '−';
  if (a.type === 'IMPORT') return Number(a.amount) > 0 ? sign + money(Number(a.amount)) : '';
  if (isFiat(a.asset)) return sign + fmtFiatWithCode(a.asset, a.amount);
  return sign + Number(a.amount).toLocaleString('en-US', { maximumFractionDigits: 8 }) + ' ' + a.asset;
}

export const networkLabel = (a: ActivityItem) =>
  a.detail.chain ? `${CHAINS[a.detail.chain].name} · ${CHAINS[a.detail.chain].standard}` : '';
