// BNB Chain via viem. Deposits are detected from confirmed balance deltas rather than logs or
// block scans: public BSC nodes throttle eth_getLogs, and native coin arriving through a contract
// (most exchange withdrawals) never shows up as a plain transaction anyway.
import { createPublicClient, encodeFunctionData, erc20Abi, http, keccak256, type Hex, type PublicClient } from 'viem';
import {
  D, MIN_DEPOSIT, assetsOnNetwork, explorerTxUrl, fromMinorUnits, onChainDecimals, toMinorUnits, validateAddress,
  type CryptoSymbol, type KeyRole, type NetworkInfo,
} from '@halley/shared';
import type { ChainAdapter, DepositEvent, KeyRef, PreparedTx, TransferArgs, TxStatus } from './chain-adapter';
import type { SignerClient } from './signer.client';

const NATIVE_GAS = 21_000n;
const TOKEN_GAS = 90_000n;

export class EvmAdapter implements ChainAdapter {
  readonly chain = 'bnb' as const;
  readonly fundsGasInline = false;
  private readonly client: PublicClient;

  constructor(readonly net: NetworkInfo, private readonly signer: SignerClient) {
    this.client = createPublicClient({ transport: http(net.rpcUrl, { timeout: 20_000, retryCount: 2 }) });
  }

  supports = (asset: CryptoSymbol) => assetsOnNetwork(this.net).includes(asset);
  derive = (role: KeyRole, index: number) => this.signer.derive('bnb', role, index);
  validateAddress = (addr: string) => validateAddress('bnb', addr);
  explorerTx = (txid: string) => explorerTxUrl(this.net, txid);
  etaText = () => 'under a minute';

  private async gasPrice(): Promise<bigint> {
    const p = await this.client.getGasPrice();
    return (p * 12n) / 10n; // 20% headroom so the transaction is not stuck behind a bump
  }

  async getBalance(address: string, asset: CryptoSymbol, blockNumber?: bigint): Promise<string> {
    const at = blockNumber ? { blockNumber } : {};
    if (asset === this.net.native.symbol) {
      return fromMinorUnits(await this.client.getBalance({ address: address as Hex, ...at }), this.net.native.decimals);
    }
    const token = this.net.tokens[asset]!;
    const units = await this.client.readContract({ address: token.contract as Hex, abi: erc20Abi, functionName: 'balanceOf', args: [address as Hex], ...at });
    return fromMinorUnits(units, token.decimals);
  }

  async gasFor(asset: CryptoSymbol): Promise<string> {
    const gas = asset === this.net.native.symbol ? NATIVE_GAS : TOKEN_GAS;
    return fromMinorUnits(gas * (await this.gasPrice()), this.net.native.decimals);
  }

  async prepareTransfer(a: TransferArgs): Promise<PreparedTx> {
    const toAddress = a.to.address as Hex;
    const units = toMinorUnits(a.amount, onChainDecimals(this.net, a.asset));
    const native = a.asset === this.net.native.symbol;
    const tx = {
      nonce: await this.client.getTransactionCount({ address: a.from.address as Hex, blockTag: 'pending' }),
      gas: String(native ? NATIVE_GAS : TOKEN_GAS),
      gasPrice: String(await this.gasPrice()),
      to: native ? toAddress : this.net.tokens[a.asset]!.contract,
      value: native ? String(units) : '0',
      data: native ? '0x' : encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [toAddress, units] }),
    };
    const { rawTransaction } = await this.signer.signEvm(a, tx);
    return {
      txid: keccak256(rawTransaction),
      broadcast: async () => {
        try {
          await this.client.sendRawTransaction({ serializedTransaction: rawTransaction });
        } catch (e) {
          // Re-broadcast after a crash: the node already has it.
          if (!/already known|nonce too low|ALREADY_EXISTS/i.test(String((e as Error).message))) throw e;
        }
      },
    };
  }

  async prepareReclaim(from: KeyRef, hot: KeyRef, ref: string): Promise<PreparedTx | null> {
    const balance = await this.client.getBalance({ address: from.address as Hex });
    const fee = NATIVE_GAS * (await this.gasPrice());
    // Not worth a transaction unless at least three fees' worth comes back.
    if (balance < fee * 4n) return null;
    return this.prepareTransfer({
      from, to: { kind: 'own', ...hot }, asset: this.net.native.symbol, ref,
      amount: fromMinorUnits(balance - fee, this.net.native.decimals),
    });
  }

  async txStatus(txid: string): Promise<TxStatus> {
    const receipt = await this.client.getTransactionReceipt({ hash: txid as Hex }).catch(() => null);
    if (!receipt) return 'pending';
    if (receipt.status !== 'success') return 'failed';
    const head = await this.client.getBlockNumber();
    return head - receipt.blockNumber >= BigInt(this.net.confirmations) ? 'confirmed' : 'pending';
  }

  /**
   * Cursor = JSON baseline per asset: the balance already accounted for (credited or ours).
   * Anything above it at `head − confirmations` is a new deposit.
   */
  async scanDeposits(address: string, cursor: string | null): Promise<{ events: DepositEvent[]; cursor: string }> {
    const baseline = (cursor ? JSON.parse(cursor) : {}) as Partial<Record<CryptoSymbol, string>>;
    const at = (await this.client.getBlockNumber()) - BigInt(this.net.confirmations);
    const events: DepositEvent[] = [];
    for (const asset of assetsOnNetwork(this.net)) {
      const balance = D(await this.getBalance(address, asset, at));
      const delta = balance.minus(baseline[asset] ?? 0);
      if (delta.gte(MIN_DEPOSIT[asset])) {
        events.push({ txid: `bal:${at}:${asset}`, asset, amount: delta.toFixed(), hasTx: false });
        baseline[asset] = balance.toFixed();
      }
      // A negative delta is never a reason to touch the baseline: our own movements are folded in by
      // adjustCursor once they are confirmed, and the address is skipped while they are in flight.
    }
    return { events, cursor: JSON.stringify(baseline) };
  }

  adjustCursor(cursor: string | null, deltas: Partial<Record<CryptoSymbol, string>>): string {
    const baseline = (cursor ? JSON.parse(cursor) : {}) as Partial<Record<CryptoSymbol, string>>;
    // May legitimately go negative: a sweep can carry off a deposit that has not been scanned yet,
    // and the negative baseline is exactly what makes the next scan still credit it.
    for (const [asset, delta] of Object.entries(deltas) as [CryptoSymbol, string][]) {
      baseline[asset] = D(baseline[asset] ?? 0).plus(delta).toFixed();
    }
    return JSON.stringify(baseline);
  }

  /** Native coin burned by one of our own transactions, for exact baseline bookkeeping. */
  async txFee(txid: string): Promise<string> {
    const r = await this.client.getTransactionReceipt({ hash: txid as Hex });
    return fromMinorUnits(r.gasUsed * r.effectiveGasPrice, this.net.native.decimals);
  }
}
