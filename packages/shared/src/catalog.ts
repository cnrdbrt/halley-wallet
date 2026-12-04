// Static catalogue of supported assets and chains (HALLEY-SPEC §1.1, §6.3, Appendix B).

export type ChainId = 'tron' | 'sol' | 'bnb';
export type CryptoSymbol = 'USDT' | 'TRX' | 'SOL' | 'BNB';
export type FiatCode = 'USD' | 'EUR' | 'ARS';
export type AssetSymbol = CryptoSymbol | FiatCode;
export type AssetKind = 'CRYPTO' | 'FIAT';

export interface ChainInfo {
  id: ChainId;
  name: string;
  standard: string;
  confirmations: number | 'finalized';
  coinType: number;
  explorerName: string;
  explorerTx: string;
  addressPlaceholder: string;
  speed: string;
}

export const CHAINS: Record<ChainId, ChainInfo> = {
  tron: {
    id: 'tron', name: 'Tron', standard: 'TRC-20', confirmations: 19, coinType: 195,
    explorerName: 'Tronscan', explorerTx: 'https://tronscan.org/#/transaction/',
    addressPlaceholder: 'Tron address (starts with T)', speed: 'a few seconds',
  },
  sol: {
    id: 'sol', name: 'Solana', standard: 'SPL', confirmations: 'finalized', coinType: 501,
    explorerName: 'Solscan', explorerTx: 'https://solscan.io/tx/',
    addressPlaceholder: 'Solana address', speed: 'about a second',
  },
  bnb: {
    id: 'bnb', name: 'BNB Chain', standard: 'BEP-20', confirmations: 15, coinType: 60,
    explorerName: 'BscScan', explorerTx: 'https://bscscan.com/tx/',
    addressPlaceholder: 'BNB Chain address (starts with 0x)', speed: 'a few seconds',
  },
};

export const CHAIN_IDS = Object.keys(CHAINS) as ChainId[];

export interface CryptoAsset {
  symbol: CryptoSymbol;
  name: string;
  decimals: number;
  kind: 'CRYPTO';
  chains: ChainId[];
  /** Token contract / mint per chain; absent = native coin. */
  contracts: Partial<Record<ChainId, string>>;
}

export interface FiatAsset {
  symbol: FiatCode;
  name: string;
  decimals: number;
  kind: 'FIAT';
  sign: string;
  /** Decimals shown in the UI (ARS is shown without cents). */
  displayDecimals: number;
}

export const CRYPTO_ASSETS: CryptoAsset[] = [
  {
    symbol: 'USDT', name: 'Tether USD', decimals: 6, kind: 'CRYPTO', chains: ['tron', 'sol', 'bnb'],
    contracts: {
      tron: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
      sol: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
      bnb: '0x55d398326f99059fF775485246999027B3197955',
    },
  },
  { symbol: 'TRX', name: 'Tron', decimals: 6, kind: 'CRYPTO', chains: ['tron'], contracts: {} },
  { symbol: 'SOL', name: 'Solana', decimals: 9, kind: 'CRYPTO', chains: ['sol'], contracts: {} },
  { symbol: 'BNB', name: 'BNB', decimals: 18, kind: 'CRYPTO', chains: ['bnb'], contracts: {} },
];

export const FIAT_ASSETS: FiatAsset[] = [
  { symbol: 'USD', name: 'US Dollar', decimals: 2, kind: 'FIAT', sign: '$', displayDecimals: 2 },
  { symbol: 'EUR', name: 'Euro', decimals: 2, kind: 'FIAT', sign: '€', displayDecimals: 2 },
  { symbol: 'ARS', name: 'Argentine Peso', decimals: 2, kind: 'FIAT', sign: '$', displayDecimals: 0 },
];

export const ALL_ASSETS: (CryptoAsset | FiatAsset)[] = [...CRYPTO_ASSETS, ...FIAT_ASSETS];

export const CRYPTO_SYMBOLS = CRYPTO_ASSETS.map((a) => a.symbol);
export const FIAT_CODES = FIAT_ASSETS.map((a) => a.symbol);

export const isFiat = (sym: string): sym is FiatCode => (FIAT_CODES as string[]).includes(sym);
export const isCrypto = (sym: string): sym is CryptoSymbol => (CRYPTO_SYMBOLS as string[]).includes(sym);

export function getAsset(sym: string): CryptoAsset | FiatAsset {
  const a = ALL_ASSETS.find((x) => x.symbol === sym);
  if (!a) throw new Error(`Unknown asset ${sym}`);
  return a;
}
export const getCrypto = (sym: string) => getAsset(sym) as CryptoAsset;
export const getFiat = (sym: string) => getAsset(sym) as FiatAsset;

export const ACCENTS = [
  { id: 'orange', color: '#ff5c1a', ink: '#0b0c0f' },
  { id: 'blue', color: '#3b7cff', ink: '#ffffff' },
  { id: 'green', color: '#22c55e', ink: '#0b0c0f' },
  { id: 'violet', color: '#8b5cf6', ink: '#ffffff' },
  { id: 'gold', color: '#f5b90b', ink: '#0b0c0f' },
] as const;
export type AccentId = (typeof ACCENTS)[number]['id'];
export type ThemeId = 'dark' | 'light';
export type AssetSort = 'value' | 'valueAsc' | 'default';
