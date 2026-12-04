// Double-entry ledger rules (HALLEY-SPEC §3.1, §6.1). This is the pure, storage-free
// core: the API's LedgerService wraps the same checks in a Postgres transaction, and
// mock mode runs it in memory so the whole UX works without a backend.
import { D, Decimal, type Amount } from './money';

export type LedgerKind =
  | 'USER'
  | 'CUSTODY_HOT'
  | 'CUSTODY_COLD'
  | 'PENDING_WITHDRAWAL'
  | 'REVENUE_SPREAD'
  | 'EXPENSE_GAS'
  | 'PSP'
  | 'SUSPENSE'
  /** House inventory that takes the other side of instant conversions. */
  | 'TREASURY';

export type JournalType =
  | 'SEED'
  | 'DEPOSIT'
  | 'WITHDRAWAL_RESERVE'
  | 'WITHDRAWAL_SETTLE'
  | 'WITHDRAWAL_REFUND'
  | 'CONVERSION'
  | 'FIAT_IN'
  | 'FIAT_OUT_RESERVE'
  | 'FIAT_OUT_SETTLE'
  | 'FIAT_OUT_REFUND'
  | 'IMPORT_SWEEP'
  | 'ADJUSTMENT';

export interface Posting {
  /** Ledger account id, e.g. `USER:{accountId}:{asset}`. The asset is always the last segment. */
  account: string;
  /** Signed decimal string: + credit / − debit. */
  amount: Amount;
}

export interface Journal {
  id: string;
  type: JournalType;
  refId?: string;
  idempotencyKey?: string;
  actor: string;
  note?: string;
  createdAt: number;
  postings: Posting[];
}

export const ledgerAccount = {
  user: (accountId: string, asset: string) => `USER:${accountId}:${asset}`,
  custodyHot: (chain: string, asset: string) => `CUSTODY_HOT:${chain}:${asset}`,
  custodyCold: (chain: string, asset: string) => `CUSTODY_COLD:${chain}:${asset}`,
  pendingWithdrawal: (asset: string) => `PENDING_WITHDRAWAL:${asset}`,
  revenueSpread: (asset: string) => `REVENUE_SPREAD:${asset}`,
  expenseGas: (chain: string, asset: string) => `EXPENSE_GAS:${chain}:${asset}`,
  psp: (currency: string) => `PSP:${currency}`,
  suspense: (currency: string) => `SUSPENSE:${currency}`,
  treasury: (asset: string) => `TREASURY:${asset}`,
};

export const accountAsset = (account: string) => account.slice(account.lastIndexOf(':') + 1);
export const accountKind = (account: string) => account.slice(0, account.indexOf(':')) as LedgerKind;

export class LedgerError extends Error {
  constructor(
    public code: 'UNBALANCED' | 'INSUFFICIENT_FUNDS' | 'EMPTY' | 'DUPLICATE',
    message: string,
  ) {
    super(message);
  }
}

/** Rule 1 of the ledger: postings must net to zero for every asset they touch. */
export function assertBalanced(postings: Posting[]): void {
  if (!postings.length) throw new LedgerError('EMPTY', 'Journal has no postings');
  const perAsset = new Map<string, Decimal>();
  for (const p of postings) {
    const asset = accountAsset(p.account);
    perAsset.set(asset, (perAsset.get(asset) ?? D(0)).plus(p.amount));
  }
  for (const [asset, sum] of perAsset) {
    if (!sum.isZero()) throw new LedgerError('UNBALANCED', `Postings for ${asset} do not net to zero`);
  }
}

/** Net change per ledger account for a set of postings. */
export function netByAccount(postings: Posting[]): Map<string, Decimal> {
  const net = new Map<string, Decimal>();
  for (const p of postings) net.set(p.account, (net.get(p.account) ?? D(0)).plus(p.amount));
  return net;
}

export interface LedgerSnapshot {
  journals: Journal[];
}

export class Ledger {
  private journals: Journal[] = [];
  private balances = new Map<string, Decimal>();
  private keys = new Map<string, Journal>();

  constructor(snapshot?: LedgerSnapshot) {
    for (const j of snapshot?.journals ?? []) this.apply(j);
  }

  /**
   * Post a journal atomically. Rejects when postings do not net to zero per asset
   * or when any USER account would go negative. Re-posting an idempotency key
   * returns the original journal without applying it twice.
   */
  post(journal: Journal): Journal {
    if (journal.idempotencyKey) {
      const prior = this.keys.get(journal.idempotencyKey);
      if (prior) return prior;
    }
    assertBalanced(journal.postings);
    const next = new Map<string, Decimal>();
    for (const [account, delta] of netByAccount(journal.postings)) next.set(account, this.balanceOf(account).plus(delta));
    for (const [account, bal] of next) {
      if (accountKind(account) === 'USER' && bal.isNegative()) {
        throw new LedgerError('INSUFFICIENT_FUNDS', `Not enough ${accountAsset(account)}`);
      }
    }
    this.apply(journal);
    return journal;
  }

  private apply(j: Journal) {
    for (const p of j.postings) {
      this.balances.set(p.account, this.balanceOf(p.account).plus(p.amount));
    }
    this.journals.push(j);
    if (j.idempotencyKey) this.keys.set(j.idempotencyKey, j);
  }

  balanceOf(account: string): Decimal {
    return this.balances.get(account) ?? D(0);
  }

  userBalance(accountId: string, asset: string): Decimal {
    return this.balanceOf(ledgerAccount.user(accountId, asset));
  }

  /** Σ of every USER balance for an asset — the left side of the solvency invariant (§3.2). */
  totalUserLiability(asset: string): Decimal {
    let sum = D(0);
    for (const [account, bal] of this.balances) {
      if (accountKind(account) === 'USER' && accountAsset(account) === asset) sum = sum.plus(bal);
    }
    return sum;
  }

  /** Rebuild balances from postings and report any drift (the nightly `reconcile`). */
  reconcile(): { account: string; materialised: Amount; rebuilt: Amount }[] {
    const rebuilt = new Map<string, Decimal>();
    for (const j of this.journals) {
      for (const p of j.postings) rebuilt.set(p.account, (rebuilt.get(p.account) ?? D(0)).plus(p.amount));
    }
    const drift: { account: string; materialised: Amount; rebuilt: Amount }[] = [];
    for (const account of new Set([...rebuilt.keys(), ...this.balances.keys()])) {
      const a = this.balanceOf(account);
      const b = rebuilt.get(account) ?? D(0);
      if (!a.eq(b)) drift.push({ account, materialised: a.toFixed(), rebuilt: b.toFixed() });
    }
    return drift;
  }

  snapshot(): LedgerSnapshot {
    return { journals: this.journals };
  }
}

export const neg = (v: Decimal.Value): Amount => D(v).neg().toFixed();
export const pos = (v: Decimal.Value): Amount => D(v).toFixed();
