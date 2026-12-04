// Tron via TronGrid. Transactions are built by the node, verified and signed by apps/signer,
// and broadcast here. Deposits come from TronGrid's confirmed per-address history.
import { TronWeb } from 'tronweb';
import {
  D, MIN_DEPOSIT, assetsOnNetwork, explorerTxUrl, fromMinorUnits, onChainDecimals, toMinorUnits, validateAddress,
  type CryptoSymbol, type KeyRole, type NetworkInfo,
} from '@halley/shared';
import type { ChainAdapter, DepositEvent, KeyRef, PreparedTx, TransferArgs, TxStatus } from './chain-adapter';
import type { SignerClient } from './signer.client';

const SUN = 6;
/** Worst case for a TRC-20 transfer to an address that has never held the token (~130k energy at 210 sun, plus bandwidth). */
const TOKEN_GAS_TRX = '30';
const FEE_LIMIT_SUN = 30_000_000;

interface Trc20Row { transaction_id: string; from: string; to: string; value: string; block_timestamp: number; token_info?: { address?: string } }
interface TrxRow {
  txID: string; block_timestamp: number; ret?: { contractRet?: string }[];
  raw_data: { contract: { type: string; parameter: { value: { amount?: number; owner_address?: string; to_address?: string } } }[] };
}

export class TronAdapter implements ChainAdapter {
  readonly chain = 'tron' as const;
  readonly fundsGasInline = false;
  private readonly tron: TronWeb;
  private readonly headers: Record<string, string>;

  constructor(readonly net: NetworkInfo, private readonly signer: SignerClient, apiKey?: string) {
    this.headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
    this.tron = new TronWeb({ fullHost: net.rpcUrl, headers: this.headers });
  }

  supports = (asset: CryptoSymbol) => assetsOnNetwork(this.net).includes(asset);
  derive = (role: KeyRole, index: number) => this.signer.derive('tron', role, index);
  validateAddress = (addr: string) => validateAddress('tron', addr);
  explorerTx = (txid: string) => explorerTxUrl(this.net, txid);
  etaText = () => 'about a minute';

  async getBalance(address: string, asset: CryptoSymbol): Promise<string> {
    if (asset === 'TRX') return fromMinorUnits(BigInt(await this.tron.trx.getBalance(address)), SUN);
    const token = this.net.tokens[asset]!;
    const res = await this.tron.transactionBuilder.triggerConstantContract(
      token.contract, 'balanceOf(address)', {}, [{ type: 'address', value: address }], address,
    );
    return fromMinorUnits(BigInt('0x' + (res.constant_result?.[0] || '0')), token.decimals);
  }

  /** TRX sends ride on the free daily bandwidth of the sender; TRC-20 sends burn TRX for energy. */
  async gasFor(asset: CryptoSymbol): Promise<string> {
    return asset === 'TRX' ? '1' : TOKEN_GAS_TRX;
  }

  async prepareTransfer(a: TransferArgs): Promise<PreparedTx> {
    const to = a.to.address;
    const units = toMinorUnits(a.amount, onChainDecimals(this.net, a.asset));
    let tx;
    if (a.asset === 'TRX') {
      tx = await this.tron.transactionBuilder.sendTrx(to, Number(units), a.from.address);
    } else {
      const res = await this.tron.transactionBuilder.triggerSmartContract(
        this.net.tokens[a.asset]!.contract, 'transfer(address,uint256)', { feeLimit: FEE_LIMIT_SUN, callValue: 0 },
        [{ type: 'address', value: to }, { type: 'uint256', value: units.toString() }], a.from.address,
      );
      if (!res.result?.result) throw new Error('TronGrid refused to build the TRC-20 transfer');
      tx = res.transaction;
    }
    // One hour instead of the default minute, so a slow signer or a retry after a crash still lands.
    tx = await this.tron.transactionBuilder.extendExpiration(tx, 3600);
    const { signature } = await this.signer.signTron(a, tx);
    const signed = { ...tx, signature: [signature] };
    return {
      txid: tx.txID,
      broadcast: async () => {
        const out = await this.tron.trx.sendRawTransaction(signed);
        const code = String((out as { code?: string }).code ?? '');
        if (!(out as { result?: boolean }).result && !/DUP_TRANSACTION/.test(code)) {
          throw new Error(`Tron broadcast failed: ${code || 'unknown'}`);
        }
      },
    };
  }

  async prepareReclaim(from: KeyRef, hot: KeyRef, ref: string): Promise<PreparedTx | null> {
    const balance = D(await this.getBalance(from.address, 'TRX'));
    // Leave 1 TRX behind in case the free bandwidth is used up; skip dust.
    if (balance.lt(3)) return null;
    return this.prepareTransfer({ from, to: { kind: 'own', ...hot }, asset: 'TRX', amount: balance.minus(1).toFixed(SUN), ref });
  }

  async txStatus(txid: string): Promise<TxStatus> {
    // walletsolidity only knows transactions that are already irreversible.
    const info = (await this.tron.fullNode.request('walletsolidity/gettransactioninfobyid', { value: txid }, 'post')) as {
      id?: string; result?: string; receipt?: { result?: string };
    };
    if (!info?.id) return 'pending';
    if (info.result === 'FAILED' || (info.receipt?.result && info.receipt.result !== 'SUCCESS')) return 'failed';
    return 'confirmed';
  }

  private async grid<T>(path: string): Promise<T[]> {
    const res = await fetch(this.net.rpcUrl + path, { headers: this.headers, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`TronGrid ${res.status} on ${path.split('?')[0]}`);
    return ((await res.json()) as { data?: T[] }).data ?? [];
  }

  /** Cursor = "trc20Ts:trxTs": newest block timestamp (ms) processed in each history, paged independently. */
  async scanDeposits(address: string, cursor: string | null, hotAddress: string): Promise<{ events: DepositEvent[]; cursor: string }> {
    const [c20, cTrx] = (cursor ?? '0:0').split(':').map(Number);
    const q = (since: number) => `only_to=true&only_confirmed=true&limit=50&order_by=block_timestamp,asc&min_timestamp=${since + 1}`;
    const events: DepositEvent[] = [];
    let new20 = c20;
    let newTrx = cTrx;

    const usdt = this.net.tokens.USDT;
    if (usdt) {
      for (const r of await this.grid<Trc20Row>(`/v1/accounts/${address}/transactions/trc20?${q(c20)}&contract_address=${usdt.contract}`)) {
        new20 = Math.max(new20, r.block_timestamp);
        if (r.to !== address || r.from === hotAddress) continue;
        const amount = fromMinorUnits(BigInt(r.value), usdt.decimals);
        if (D(amount).gte(MIN_DEPOSIT.USDT)) {
          events.push({ txid: r.transaction_id, asset: 'USDT', amount, fromAddress: r.from, hasTx: true });
        } else {
          console.warn(`[tron] skip dust ${amount} USDT tx=${r.transaction_id}`);
        }
      }
    }
    for (const r of await this.grid<TrxRow>(`/v1/accounts/${address}/transactions?${q(cTrx)}`)) {
      newTrx = Math.max(newTrx, r.block_timestamp);
      const c = r.raw_data.contract[0];
      const v = c?.parameter.value;
      if (c?.type !== 'TransferContract' || r.ret?.[0]?.contractRet !== 'SUCCESS' || !v?.amount || !v.to_address) continue;
      const from = TronWeb.address.fromHex(v.owner_address ?? '');
      if (TronWeb.address.fromHex(v.to_address) !== address || from === hotAddress) continue;
      const amount = fromMinorUnits(BigInt(v.amount), SUN);
      if (D(amount).gte(MIN_DEPOSIT.TRX)) events.push({ txid: r.txID, asset: 'TRX', amount, fromAddress: from, hasTx: true });
    }
    return { events, cursor: `${new20}:${newTrx}` };
  }
}
