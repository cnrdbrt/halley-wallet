// Form drafts that must survive a route change (Send → Confirm → Done, Cash → Confirm…).
// Never persisted: bank details and addresses disappear with the tab.
import { create } from 'zustand';
import { emptyBankForm, type AssetSymbol, type BankForm, type ChainId, type CryptoSymbol, type FiatCode, type TwofaMethod } from '@halley/shared';

export interface DoneInfo {
  title: string;
  sub: string;
  addr?: string;
}

interface Drafts {
  send: { sym: CryptoSymbol; net: ChainId; to: string; amt: string; fromAddress: string; etaText: string };
  recv: { sym: CryptoSymbol; net: ChainId };
  swap: { from: AssetSymbol; to: AssetSymbol; amt: string };
  cash: { mode: 'deposit' | 'withdraw'; cur: FiatCode; amt: string; bank: BankForm; saveBene: boolean };
  done: DoneInfo | null;
  /** Recovery code fresh from the API — shown once, then dropped. */
  issued: { recoveryCode: string; methodLabel: 'password' | 'Telegram' | 'Passkey'; restored: boolean } | null;
  challenge: { challengeId: string; purpose: 'tglogin' | '2fa'; twofaMethod: TwofaMethod | null } | null;
  resetToken: string | null;
  patch<K extends 'send' | 'recv' | 'swap' | 'cash'>(key: K, p: Partial<Drafts[K]>): void;
  set(p: Partial<Pick<Drafts, 'done' | 'issued' | 'challenge' | 'resetToken'>>): void;
  resetForms(): void;
}

const forms = () => ({
  send: { sym: 'USDT' as CryptoSymbol, net: 'tron' as ChainId, to: '', amt: '', fromAddress: '', etaText: '' },
  recv: { sym: 'USDT' as CryptoSymbol, net: 'tron' as ChainId },
  swap: { from: 'USDT' as AssetSymbol, to: 'USD' as AssetSymbol, amt: '' },
  cash: { mode: 'deposit' as const, cur: 'USD' as FiatCode, amt: '', bank: emptyBankForm(), saveBene: true },
});

export const useDrafts = create<Drafts>()((set) => ({
  ...forms(),
  done: null,
  issued: null,
  challenge: null,
  resetToken: null,
  patch: (key, p) => set((s) => ({ [key]: { ...s[key], ...p } }) as Partial<Drafts>),
  set: (p) => set(p),
  resetForms: () => set({ ...forms(), done: null }),
}));
