import { Inject, Injectable } from '@nestjs/common';
import {
  CHAINS, CHAIN_IDS, getCrypto, mockAddress, mockTxid, validateAddress, type ChainId, type CryptoSymbol, type KeyRole,
} from '@halley/shared';
import { CONFIG, type Config } from '../config';
import type { ChainAdapter, KeyRef, PreparedTx, TransferArgs, TxStatus } from './chain-adapter';
import { EvmAdapter } from './evm.adapter';
import { SignerClient } from './signer.client';
import { SolanaAdapter } from './solana.adapter';
import { TronAdapter } from './tron.adapter';

/** Simulated chain: checksum-valid addresses from public seeds, no keys, transfers "confirm" after a delay. */
class MockChainAdapter implements ChainAdapter {
  readonly net = null;
  readonly fundsGasInline = true;
  private readonly seenAt = new Map<string, number>();

  constructor(readonly chain: ChainId, private readonly confirmMs: number) {}

  supports = (asset: CryptoSymbol) => getCrypto(asset).chains.includes(this.chain);
  derive = async (role: KeyRole, index: number) => mockAddress(this.chain, `${role}:${index}`);
  validateAddress = (addr: string) => validateAddress(this.chain, addr);
  getBalance = async () => '0';
  gasFor = async () => '0';
  explorerTx = (txid: string) => CHAINS[this.chain].explorerTx + txid;
  etaText = () => CHAINS[this.chain].speed;
  scanDeposits = async (_a: string, cursor: string | null) => ({ events: [], cursor: cursor ?? '' });
  prepareReclaim = async (_f: KeyRef, _h: KeyRef, _r: string): Promise<PreparedTx | null> => null;

  async prepareTransfer(a: TransferArgs): Promise<PreparedTx> {
    const txid = mockTxid(this.chain, `${a.ref}:${a.from.role}:${a.from.index}`);
    // Internal legs (hot → one-time) confirm instantly; only the user-facing send takes `confirmMs`.
    const external = a.to.kind === 'external';
    return { txid, broadcast: async () => void (external && this.seenAt.set(txid, this.seenAt.get(txid) ?? Date.now())) };
  }

  async txStatus(txid: string): Promise<TxStatus> {
    const at = this.seenAt.get(txid);
    if (at === undefined) return 'confirmed'; // process restarted: nothing to wait for in a simulation
    return Date.now() - at >= this.confirmMs ? 'confirmed' : 'pending';
  }
}

@Injectable()
export class ChainsService {
  private readonly adapters = new Map<ChainId, ChainAdapter>();

  constructor(@Inject(CONFIG) private readonly config: Config, signer: SignerClient) {
    for (const chain of CHAIN_IDS) {
      if (!config.networks) this.adapters.set(chain, new MockChainAdapter(chain, config.MOCK_WITHDRAWAL_MS));
      else if (chain === 'tron') this.adapters.set(chain, new TronAdapter(config.networks.tron, signer, config.TRONGRID_API_KEY));
      else if (chain === 'sol') this.adapters.set(chain, new SolanaAdapter(config.networks.sol, signer));
      else this.adapters.set(chain, new EvmAdapter(config.networks.bnb, signer));
    }
  }

  get(chain: ChainId): ChainAdapter {
    return this.adapters.get(chain)!;
  }

  all(): ChainAdapter[] {
    return [...this.adapters.values()];
  }

  /** The chains an asset can actually move on in this network (e.g. no USDT-on-Solana on devnet without a test mint). */
  chainsFor(asset: CryptoSymbol): ChainId[] {
    const chains = getCrypto(asset).chains.filter((c) => this.get(c).supports(asset));
    // Vita settles Tether on TRC20 only. Other assets keep every chain the adapter supports.
    if (this.vitaUsdtOnly && asset === 'USDT') return chains.filter((c) => c === 'tron');
    return chains;
  }

  private get vitaUsdtOnly() {
    return this.config.vitaEnabled;
  }
}
