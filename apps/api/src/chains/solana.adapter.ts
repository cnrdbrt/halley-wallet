// Solana via JSON-RPC. One transaction can carry the token transfer, the recipient's token-account
// creation and a gas top-up, so funding a one-time address is a single signature.
import {
  createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction, createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { Connection, PublicKey, SystemProgram, Transaction, type ParsedTransactionWithMeta } from '@solana/web3.js';
import { base58 } from '@scure/base';
import {
  D, MIN_DEPOSIT, assetsOnNetwork, explorerTxUrl, fromMinorUnits, onChainDecimals, toMinorUnits, validateAddress,
  type CryptoSymbol, type KeyRole, type NetworkInfo,
} from '@halley/shared';
import type { ChainAdapter, DepositEvent, KeyRef, PreparedTx, TransferArgs, TxStatus } from './chain-adapter';
import type { SignerClient } from './signer.client';

const LAMPORTS = 9;
const FEE = 5000n; // lamports per signature, no priority fee
const RENT_SYSTEM = 890_880n; // rent-exempt minimum for a plain account
const RENT_TOKEN_ACCOUNT = 2_039_280n;

export class SolanaAdapter implements ChainAdapter {
  readonly chain = 'sol' as const;
  readonly fundsGasInline = true;
  private readonly conn: Connection;

  constructor(readonly net: NetworkInfo, private readonly signer: SignerClient) {
    this.conn = new Connection(net.rpcUrl, 'confirmed');
  }

  supports = (asset: CryptoSymbol) => assetsOnNetwork(this.net).includes(asset);
  derive = (role: KeyRole, index: number) => this.signer.derive('sol', role, index);
  validateAddress = (addr: string) => validateAddress('sol', addr);
  explorerTx = (txid: string) => explorerTxUrl(this.net, txid);
  etaText = () => 'under a minute';

  private mint(asset: CryptoSymbol) {
    return new PublicKey(this.net.tokens[asset]!.contract);
  }

  async getBalance(address: string, asset: CryptoSymbol): Promise<string> {
    const owner = new PublicKey(address);
    if (asset === 'SOL') return fromMinorUnits(BigInt(await this.conn.getBalance(owner, 'finalized')), LAMPORTS);
    const ata = getAssociatedTokenAddressSync(this.mint(asset), owner, true);
    const res = await this.conn.getTokenAccountBalance(ata, 'finalized').catch(() => null);
    return res ? fromMinorUnits(BigInt(res.value.amount), res.value.decimals) : '0';
  }

  /**
   * A one-time address must never be left holding less than the rent-exempt minimum (the network
   * rejects that), so it is funded to stay above it and swept to zero afterwards by prepareReclaim:
   * send fee + reclaim fee + rent floor, plus the recipient's token account if one must be created.
   */
  async gasFor(asset: CryptoSymbol): Promise<string> {
    const lamports = FEE * 2n + RENT_SYSTEM + (asset === 'SOL' ? 0n : RENT_TOKEN_ACCOUNT);
    return fromMinorUnits(lamports, LAMPORTS);
  }

  async prepareTransfer(a: TransferArgs): Promise<PreparedTx> {
    const from = new PublicKey(a.from.address);
    const to = new PublicKey(a.to.address);
    const units = toMinorUnits(a.amount, onChainDecimals(this.net, a.asset));
    const tx = new Transaction();

    if (a.asset === 'SOL') {
      tx.add(SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: units }));
    } else {
      const mint = this.mint(a.asset);
      const src = getAssociatedTokenAddressSync(mint, from, true);
      const dst = getAssociatedTokenAddressSync(mint, to, true);
      tx.add(createAssociatedTokenAccountIdempotentInstruction(from, dst, to, mint));
      tx.add(createTransferCheckedInstruction(src, mint, dst, from, units, this.net.tokens[a.asset]!.decimals));
      if (a.gasTopUp && a.to.kind === 'own') {
        tx.add(SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: toMinorUnits(a.gasTopUp, LAMPORTS) }));
      }
      // A one-time address is finished after this send: close its token account so the rent returns to the hot wallet.
      if (a.from.role === 'outbound') {
        tx.add(createCloseAccountInstruction(src, new PublicKey(await this.derive('hot', 0)), from));
      }
    }

    const { blockhash, lastValidBlockHeight } = await this.conn.getLatestBlockhash('finalized');
    tx.feePayer = from;
    tx.recentBlockhash = blockhash;
    tx.lastValidBlockHeight = lastValidBlockHeight;
    const message = tx.compileMessage().serialize();
    const { signature } = await this.signer.signSolana(a, message.toString('base64'));
    const sig = Buffer.from(signature, 'base64');
    tx.addSignature(from, sig);
    const raw = tx.serialize();
    return {
      txid: base58.encode(sig),
      broadcast: async () => {
        await this.conn.sendRawTransaction(raw, { skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 5 }).catch((e: Error) => {
          if (!/already been processed|AlreadyProcessed/i.test(e.message)) throw e;
        });
      },
    };
  }

  async prepareReclaim(from: KeyRef, hot: KeyRef, ref: string): Promise<PreparedTx | null> {
    const balance = BigInt(await this.conn.getBalance(new PublicKey(from.address), 'confirmed'));
    if (balance <= FEE * 4n) return null;
    // Exactly everything minus the fee: the account ends at zero, which the rent rules allow.
    return this.prepareTransfer({ from, to: { kind: 'own', ...hot }, asset: 'SOL', amount: fromMinorUnits(balance - FEE, LAMPORTS), ref });
  }

  async txStatus(txid: string): Promise<TxStatus> {
    const { value } = await this.conn.getSignatureStatuses([txid], { searchTransactionHistory: true });
    const s = value[0];
    if (!s) return 'pending';
    if (s.err) return 'failed';
    return s.confirmationStatus === 'finalized' ? 'confirmed' : 'pending';
  }

  /** Cursor = "nativeSig|tokenSig": newest finalized signature seen on the address and on its USDT token account. */
  async scanDeposits(address: string, cursor: string | null, hotAddress: string): Promise<{ events: DepositEvent[]; cursor: string }> {
    const [curNative, curToken] = (cursor ?? '|').split('|');
    const owner = new PublicKey(address);
    const events: DepositEvent[] = [];

    const walk = async (account: PublicKey, until: string, pick: (tx: ParsedTransactionWithMeta, sig: string) => DepositEvent | null) => {
      // Newest first, paged backwards until the cursor, so a busy address never drops a deposit.
      const sigs: Awaited<ReturnType<Connection['getSignaturesForAddress']>> = [];
      for (let before: string | undefined, page = 0; page < 20; page++) {
        const batch = await this.conn.getSignaturesForAddress(account, { until: until || undefined, before, limit: 100 }, 'finalized');
        sigs.push(...batch);
        if (batch.length < 100) break;
        before = batch[batch.length - 1].signature;
      }
      for (const s of [...sigs].reverse()) {
        if (s.err) continue;
        const tx = await this.conn.getParsedTransaction(s.signature, { commitment: 'finalized', maxSupportedTransactionVersion: 0 });
        const ev = tx ? pick(tx, s.signature) : null;
        if (ev) events.push(ev);
      }
      return sigs[0]?.signature ?? until;
    };

    const payer = (tx: ParsedTransactionWithMeta) => tx.transaction.message.accountKeys[0]?.pubkey.toBase58();

    const nextNative = await walk(owner, curNative, (tx, sig) => {
      const i = tx.transaction.message.accountKeys.findIndex((k) => k.pubkey.equals(owner));
      if (i < 0 || !tx.meta || payer(tx) === hotAddress || payer(tx) === address) return null;
      const delta = BigInt(tx.meta.postBalances[i]) - BigInt(tx.meta.preBalances[i]);
      const amount = fromMinorUnits(delta > 0n ? delta : 0n, LAMPORTS);
      return D(amount).gte(MIN_DEPOSIT.SOL) ? { txid: sig, asset: 'SOL', amount, fromAddress: payer(tx), hasTx: true } : null;
    });

    let nextToken = curToken;
    const usdt = this.net.tokens.USDT;
    if (usdt) {
      const ata = getAssociatedTokenAddressSync(new PublicKey(usdt.contract), owner, true);
      nextToken = await walk(ata, curToken, (tx, sig) => {
        if (!tx.meta || payer(tx) === hotAddress || payer(tx) === address) return null;
        const bal = (rows: typeof tx.meta.preTokenBalances) =>
          BigInt(rows?.find((b) => b.owner === address && b.mint === usdt.contract)?.uiTokenAmount.amount ?? '0');
        const delta = bal(tx.meta.postTokenBalances) - bal(tx.meta.preTokenBalances);
        const amount = fromMinorUnits(delta > 0n ? delta : 0n, usdt.decimals);
        return D(amount).gte(MIN_DEPOSIT.USDT) ? { txid: sig, asset: 'USDT', amount, fromAddress: payer(tx), hasTx: true } : null;
      });
    }
    return { events, cursor: `${nextNative}|${nextToken}` };
  }
}
