// Per-network chain parameters. MODE=testnet and MODE=mainnet differ only in this table
// (and in the keys the signer holds). RPC URLs and token contracts can be overridden by env.
import type { ChainId, CryptoSymbol } from './catalog';

export type NetworkMode = 'testnet' | 'mainnet';

export interface TokenOnChain {
  /** Contract address / SPL mint. */
  contract: string;
  /** On-chain decimals — NOT the ledger's. USDT is 6 on Tron/Solana but 18 on BNB Chain. */
  decimals: number;
}

export interface NetworkInfo {
  chain: ChainId;
  mode: NetworkMode;
  label: string;
  rpcUrl: string;
  explorerName: string;
  explorerTx: string;
  native: { symbol: CryptoSymbol; decimals: number };
  tokens: Partial<Record<CryptoSymbol, TokenOnChain>>;
  /** EVM only. */
  chainId?: number;
  /** Confirmations before a deposit is credited (Solana uses the `finalized` commitment instead). */
  confirmations: number;
}

export const NETWORKS: Record<NetworkMode, Record<ChainId, NetworkInfo>> = {
  mainnet: {
    tron: {
      chain: 'tron', mode: 'mainnet', label: 'Tron', rpcUrl: 'https://api.trongrid.io', confirmations: 19,
      explorerName: 'Tronscan', explorerTx: 'https://tronscan.org/#/transaction/',
      native: { symbol: 'TRX', decimals: 6 },
      tokens: { USDT: { contract: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', decimals: 6 } },
    },
    sol: {
      chain: 'sol', mode: 'mainnet', label: 'Solana', rpcUrl: 'https://api.mainnet-beta.solana.com', confirmations: 0,
      explorerName: 'Solscan', explorerTx: 'https://solscan.io/tx/',
      native: { symbol: 'SOL', decimals: 9 },
      tokens: { USDT: { contract: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', decimals: 6 } },
    },
    bnb: {
      chain: 'bnb', mode: 'mainnet', label: 'BNB Chain', rpcUrl: 'https://bsc-dataseed.bnbchain.org', chainId: 56, confirmations: 15,
      explorerName: 'BscScan', explorerTx: 'https://bscscan.com/tx/',
      native: { symbol: 'BNB', decimals: 18 },
      tokens: { USDT: { contract: '0x55d398326f99059fF775485246999027B3197955', decimals: 18 } },
    },
  },
  testnet: {
    tron: {
      chain: 'tron', mode: 'testnet', label: 'Tron Nile testnet', rpcUrl: 'https://nile.trongrid.io', confirmations: 19,
      explorerName: 'Nile Tronscan', explorerTx: 'https://nile.tronscan.org/#/transaction/',
      native: { symbol: 'TRX', decimals: 6 },
      // Nile's faucet USDT. Override with TRON_USDT_CONTRACT if you use a different test token.
      tokens: { USDT: { contract: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf', decimals: 6 } },
    },
    sol: {
      chain: 'sol', mode: 'testnet', label: 'Solana devnet', rpcUrl: 'https://api.devnet.solana.com', confirmations: 0,
      explorerName: 'Solscan (devnet)', explorerTx: 'https://solscan.io/tx/',
      native: { symbol: 'SOL', decimals: 9 },
      // Tether has no devnet mint: set SOL_USDT_MINT to a 6-decimal test mint you control, or USDT-on-Solana stays off.
      tokens: {},
    },
    bnb: {
      chain: 'bnb', mode: 'testnet', label: 'BNB Chain testnet', rpcUrl: 'https://bsc-testnet-dataseed.bnbchain.org', chainId: 97, confirmations: 15,
      explorerName: 'BscScan (testnet)', explorerTx: 'https://testnet.bscscan.com/tx/',
      native: { symbol: 'BNB', decimals: 18 },
      tokens: { USDT: { contract: '0x337610d27c682E347C9cD60BD4b3b107C9d34dDd', decimals: 18 } },
    },
  },
};

/** Solscan needs `?cluster=devnet` appended on testnet. */
export const explorerTxUrl = (n: NetworkInfo, txid: string) =>
  n.explorerTx + txid + (n.chain === 'sol' && n.mode === 'testnet' ? '?cluster=devnet' : '');

/** HD roles. Each role is its own account branch so a deposit key can never collide with a hot key. */
export type KeyRole = 'hot' | 'deposit' | 'outbound';
export const ROLE_BRANCH: Record<KeyRole, number> = { deposit: 0, outbound: 1, hot: 2 };

/**
 * secp256k1 chains: m/44'/coin'/{branch}'/0/{index}.
 * Solana (ed25519, SLIP-0010) only supports hardened children: m/44'/501'/{branch}'/{index}'.
 */
export function derivationPath(chain: ChainId, role: KeyRole, index: number): string {
  const branch = ROLE_BRANCH[role];
  if (chain === 'sol') return `m/44'/501'/${branch}'/${index}'`;
  return `m/44'/${chain === 'tron' ? 195 : 60}'/${branch}'/0/${index}`;
}

type Env = Record<string, string | undefined>;

/** Network table for a mode with env overrides applied: {TRON,SOL,BNB}_RPC_URL, TRON_USDT_CONTRACT, SOL_USDT_MINT, BNB_USDT_CONTRACT. */
export function resolveNetworks(mode: NetworkMode, env: Env): Record<ChainId, NetworkInfo> {
  const base = NETWORKS[mode];
  const token = (n: NetworkInfo, contract: string | undefined, decimals: number): NetworkInfo['tokens'] =>
    contract ? { ...n.tokens, USDT: { contract, decimals: n.tokens.USDT?.decimals ?? decimals } } : n.tokens;
  return {
    tron: { ...base.tron, rpcUrl: env.TRON_RPC_URL || base.tron.rpcUrl, tokens: token(base.tron, env.TRON_USDT_CONTRACT, 6) },
    sol: { ...base.sol, rpcUrl: env.SOL_RPC_URL || base.sol.rpcUrl, tokens: token(base.sol, env.SOL_USDT_MINT, 6) },
    bnb: { ...base.bnb, rpcUrl: env.BNB_RPC_URL || base.bnb.rpcUrl, tokens: token(base.bnb, env.BNB_USDT_CONTRACT, 18) },
  };
}

/** Which assets can move on a chain in this network (native coin + configured tokens). */
export const assetsOnNetwork = (n: NetworkInfo): CryptoSymbol[] => [n.native.symbol, ...(Object.keys(n.tokens) as CryptoSymbol[])];

export const onChainDecimals = (n: NetworkInfo, asset: CryptoSymbol): number =>
  asset === n.native.symbol ? n.native.decimals : (n.tokens[asset]?.decimals ?? (() => { throw new Error(`${asset} is not configured on ${n.label}`); })());

/** Smallest deposit that is credited (and swept). Anything smaller stays on the address until it adds up. */
export const MIN_DEPOSIT: Record<CryptoSymbol, string> = { USDT: '0.1', TRX: '1', SOL: '0.01', BNB: '0.002' };
export const MIN_WITHDRAWAL: Record<CryptoSymbol, string> = { USDT: '1', TRX: '2', SOL: '0.005', BNB: '0.001' };
