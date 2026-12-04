import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import {
  CRYPTO_ASSETS, FIAT_ASSETS, HIDDEN, fmt, fmtBal, fmtFiat, getCrypto, getFiat, isFiat,
  type AccountSummary, type AssetSymbol, type BalanceRow, type ChainId, type CryptoSymbol, type FiatCode, type Me, type MePatch,
} from '@halley/shared';
import { api } from '../api';
import { useUi } from '../state/ui';

/** Public server config: network mode, live features, which chains each asset can move on. */
export const useServerConfig = () => useQuery({ queryKey: ['config'], queryFn: api.config.get, staleTime: 10 * 60_000 });

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: api.me.get, staleTime: 60_000 });
export const useSecurity = () => useQuery({ queryKey: ['security'], queryFn: api.security.get });
export const useAccounts = () => useQuery({ queryKey: ['accounts'], queryFn: api.accounts.list });
export const usePrices = () =>
  useQuery({ queryKey: ['prices'], queryFn: api.prices.get, refetchInterval: 5000, staleTime: 4000 });

export function usePatchMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: MePatch) => api.me.patch(p),
    onMutate: async (p) => {
      await qc.cancelQueries({ queryKey: ['me'] });
      const prev = qc.getQueryData<Me>(['me']);
      if (prev) qc.setQueryData<Me>(['me'], { ...prev, ...p });
      return { prev };
    },
    onError: (_e, _p, ctx) => ctx?.prev && qc.setQueryData(['me'], ctx.prev),
    onSuccess: (me) => qc.setQueryData(['me'], me),
  });
}

/** The account every screen operates on. Falls back to the first one if the stored id is gone. */
export function useActiveAccount(): { accounts: AccountSummary[]; active: AccountSummary | undefined } {
  const { data: accounts = [] } = useAccounts();
  const activeId = useUi((s) => s.activeAccountId);
  const active = accounts.find((a) => a.id === activeId) ?? accounts[0];
  return { accounts, active };
}

export const useBalances = (accountId: string | undefined) =>
  useQuery({
    queryKey: ['balances', accountId],
    queryFn: () => api.accounts.balances(accountId!),
    enabled: !!accountId,
    refetchInterval: 5000,
  });

export const useActivity = (accountId: string | undefined) =>
  useQuery({ queryKey: ['activity', accountId], queryFn: () => api.accounts.activity(accountId!), enabled: !!accountId });

/** Display-currency money, honouring "hide balances". Input is always a USD value. */
export function useMoney() {
  const { data: me } = useMe();
  const { data: prices } = usePrices();
  const cur: FiatCode = me?.displayCurrency ?? 'USD';
  const hide = me?.hideBalances ?? false;
  const usdPerUnit = Number(prices?.[cur] ?? (cur === 'USD' ? 1 : NaN));

  const money = useCallback(
    (usd: number) => (hide ? HIDDEN : Number.isFinite(usdPerUnit) ? fmtFiat(cur, usd / usdPerUnit) : '—'),
    [cur, hide, usdPerUnit],
  );
  const fiat = useCallback((code: FiatCode, n: number | string) => fmtFiat(code, n, hide), [hide]);
  const bal = useCallback((n: number | string) => (hide ? HIDDEN : fmtBal(n)), [hide]);
  return { money, fiat, bal, cur, hide };
}

export interface TokenRow {
  sym: CryptoSymbol;
  name: string;
  chains: ChainId[];
  amount: string;
  balRaw: number;
  price: number;
  change24h: number;
  valueUsd: number;
}
export interface FiatRow {
  code: FiatCode;
  name: string;
  sign: string;
  amount: string;
  balRaw: number;
  /** USD per unit. */
  rate: number;
  valueUsd: number;
}

/** Balances shaped for the screens: every crypto and fiat row, plus the visible/sorted subset. */
export function usePortfolio(accountId: string | undefined) {
  const { data: rows } = useBalances(accountId);
  const { data: me } = useMe();
  const { data: cfg } = useServerConfig();

  return useMemo(() => {
    const byAsset = new Map<AssetSymbol, BalanceRow>((rows ?? []).map((r) => [r.asset, r]));
    const allTokens: TokenRow[] = CRYPTO_ASSETS.map((a) => {
      const r = byAsset.get(a.symbol);
      return {
        sym: a.symbol, name: a.name, chains: cfg?.assets[a.symbol]?.chains ?? a.chains, amount: r?.amount ?? '0', balRaw: Number(r?.amount ?? 0),
        price: Number(r?.price ?? 0), change24h: r?.change24h ?? 0, valueUsd: Number(r?.valueUsd ?? 0),
      };
    });
    const allFiats: FiatRow[] = FIAT_ASSETS.map((f) => {
      const r = byAsset.get(f.symbol);
      return {
        code: f.symbol, name: f.name, sign: f.sign, amount: r?.amount ?? '0', balRaw: Number(r?.amount ?? 0),
        rate: Number(r?.price ?? 0), valueUsd: Number(r?.valueUsd ?? 0),
      };
    });
    const hidden = new Set<AssetSymbol>(me?.hiddenAssets ?? []);
    const sort = me?.assetSort ?? 'value';
    let tokens = allTokens.filter((t) => !hidden.has(t.sym));
    if (sort === 'value') tokens = [...tokens].sort((a, b) => b.valueUsd - a.valueUsd);
    if (sort === 'valueAsc') tokens = [...tokens].sort((a, b) => a.valueUsd - b.valueUsd);
    const fiats = allFiats.filter((f) => !hidden.has(f.code));

    // Hidden assets still count toward the total.
    const cryptoUsd = allTokens.reduce((s, t) => s + t.valueUsd, 0);
    const totalUsd = cryptoUsd + allFiats.reduce((s, f) => s + f.valueUsd, 0);
    const change = allTokens.reduce((s, t) => s + t.valueUsd * t.change24h, 0) / (cryptoUsd || 1);
    return { ready: !!rows, allTokens, allFiats, tokens, fiats, hiddenCount: hidden.size, totalUsd, change };
  }, [rows, me?.hiddenAssets, me?.assetSort, cfg]);
}

export const assetName = (sym: AssetSymbol) => (isFiat(sym) ? getFiat(sym).name : getCrypto(sym).name);
export const fmtFiatAmount = (code: FiatCode, n: number | string) => fmt(n, getFiat(code).displayDecimals);

/** Refresh everything money-related after a mutation. */
export function useRefreshMoney() {
  const qc = useQueryClient();
  return useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['balances'] });
    void qc.invalidateQueries({ queryKey: ['activity'] });
    void qc.invalidateQueries({ queryKey: ['accounts'] });
  }, [qc]);
}
