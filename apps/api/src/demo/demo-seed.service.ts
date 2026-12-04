// MODE=mock only (Appendix B): a new user starts with the prototype's accounts, balances and
// history so every screen has something to show. Never runs against real chains or rails.
import { Injectable } from '@nestjs/common';
import {
  CHAINS, depositAddressFor, getCrypto, isFiat, ledgerAccount as acc, mockAddress, mockTxid, neg, pos, shortAddr,
  type AssetSymbol, type ChainId, type Posting,
} from '@halley/shared';
import { AccountsService } from '../accounts/accounts.service';
import { ActivityService, type NewActivity } from '../accounts/activity.service';
import { LedgerService, type Tx } from '../ledger/ledger.service';

const DAY = 86_400_000;
const DEMO: { name: string; kind: 'MAIN' | 'SUB'; bal: Partial<Record<AssetSymbol, string>> }[] = [
  { name: 'Main', kind: 'MAIN', bal: { USDT: '3200', TRX: '12480.5', SOL: '24.8', BNB: '3.1', USD: '1250', EUR: '340', ARS: '185000' } },
  { name: 'Savings', kind: 'SUB', bal: { USDT: '5000', SOL: '6', USD: '400' } },
];

@Injectable()
export class DemoSeedService {
  constructor(
    private readonly accounts: AccountsService,
    private readonly ledger: LedgerService,
    private readonly activity: ActivityService,
  ) {}

  async seed(tx: Tx, userId: string) {
    for (const spec of DEMO) {
      const a = await this.accounts.createIn(tx, userId, spec.name, spec.kind);
      const postings: Posting[] = [];
      for (const [sym, amount] of Object.entries(spec.bal) as [AssetSymbol, string][]) {
        const contra = isFiat(sym) ? acc.psp(sym) : acc.custodyHot(getCrypto(sym).chains[0], sym);
        postings.push({ account: acc.user(a.id, sym), amount: pos(amount) }, { account: contra, amount: neg(amount) });
      }
      await this.ledger.post({ type: 'SEED', actor: 'demo-seed', refId: a.id, note: 'Demo balances', postings }, tx);
      if (spec.kind === 'MAIN') for (const row of this.history(a.id, a.name)) await this.activity.add(tx, row);
    }
  }

  private history(accountId: string, accountName: string): NewActivity[] {
    const t = Date.now();
    const ext = (chain: ChainId, n: number) => mockAddress(chain, `external:${n}`);
    const onchain = (chain: ChainId, txSeed: string) => {
      const txid = mockTxid(chain, txSeed);
      return { accountName, chain, txid, explorerName: CHAINS[chain].explorerName, explorerUrl: CHAINS[chain].explorerTx + txid };
    };
    const base = { accountId, status: 'DONE' as const };
    return [
      {
        ...base, createdAt: new Date(t - DAY + 3_000_000), type: 'DEPOSIT', title: 'Received USDT', asset: 'USDT', amount: '2000', direction: 1,
        sub: `Tron · from ${shortAddr(ext('tron', 1))}`,
        detail: { ...onchain('tron', 'h1'), fromAddress: ext('tron', 1), toAddress: depositAddressFor(accountId, 'tron') },
      },
      {
        ...base, createdAt: new Date(t - 2 * DAY - 9_000_000), type: 'WITHDRAWAL', title: 'Sent USDT', asset: 'USDT', amount: '500', direction: -1,
        sub: `Solana · to ${shortAddr(ext('sol', 2))}`,
        detail: { ...onchain('sol', 'h2'), toAddress: ext('sol', 2), fromAddress: mockAddress('sol', 'outbound:hist'), fromIsOneTime: true },
      },
      {
        ...base, createdAt: new Date(t - 3 * DAY + 12_000_000), type: 'CONVERSION', title: 'Swapped SOL → USDT', asset: 'USDT', amount: '300', direction: 1,
        sub: 'Instant swap', detail: { accountName, rate: '1 SOL = 146.52 USDT' },
      },
      {
        ...base, createdAt: new Date(t - 5 * DAY - 4_000_000), type: 'DEPOSIT', title: 'Received BNB', asset: 'BNB', amount: '1.2', direction: 1,
        sub: `BNB Chain · from ${shortAddr(ext('bnb', 3))}`,
        detail: { ...onchain('bnb', 'h3'), fromAddress: ext('bnb', 3), toAddress: depositAddressFor(accountId, 'bnb') },
      },
      {
        ...base, createdAt: new Date(t - 7 * DAY - 20_000_000), type: 'FIAT_IN', title: 'Deposit USD', asset: 'USD', amount: '1000', direction: 1,
        sub: 'Bank transfer', detail: { accountName, method: 'Bank transfer', reference: 'HAL-DEP-88213' },
      },
    ];
  }
}
