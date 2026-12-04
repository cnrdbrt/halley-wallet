// Ledger is truth (HALLEY-SPEC §3.1, §6.1). Every balance change is a balanced double-entry
// journal posted in one Postgres transaction with the affected Balance rows locked FOR UPDATE.
import { Injectable } from '@nestjs/common';
import { Prisma, type JournalType, type LedgerKind } from '@prisma/client';
import {
  D, Decimal, LedgerError, accountAsset, accountKind, assertBalanced, ledgerAccount, netByAccount, type Posting,
} from '@halley/shared';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../infra/prisma.service';

export type Tx = Prisma.TransactionClient;

export interface JournalInput {
  type: JournalType;
  postings: Posting[];
  actor: string;
  refId?: string;
  idempotencyKey?: string;
  note?: string;
}

/** `USER:{accountId}:{asset}` → the account id; other kinds have no single owner. */
const ownerOf = (account: string) => (accountKind(account) === 'USER' ? account.split(':')[1] : null);

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Post a journal. Pass `tx` to make it part of a larger unit of work (quote → conversion →
   * activity row); otherwise it runs in its own transaction. Rejects unbalanced journals and
   * any posting that would take a USER account below zero. Replaying an idempotency key
   * returns the original journal id without posting twice.
   */
  async post(input: JournalInput, tx?: Tx): Promise<{ journalId: string; replayed: boolean }> {
    try {
      assertBalanced(input.postings);
    } catch (e) {
      if (e instanceof LedgerError) throw new ApiException('LEDGER_' + e.code, e.message, undefined, 500);
      throw e;
    }
    return tx ? this.postIn(tx, input) : this.prisma.$transaction((t) => this.postIn(t, input), { timeout: 15_000 });
  }

  private async postIn(tx: Tx, input: JournalInput) {
    if (input.idempotencyKey) {
      const prior = await tx.journal.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { id: true } });
      if (prior) return { journalId: prior.id, replayed: true };
    }

    const net = netByAccount(input.postings);
    // Sorted so concurrent journals always take row locks in the same order (no deadlocks).
    const ids = [...net.keys()].sort();

    await tx.ledgerAccount.createMany({
      data: ids.map((id) => ({ id, asset: accountAsset(id), kind: accountKind(id) as LedgerKind, ownerId: ownerOf(id) })),
      skipDuplicates: true,
    });
    await tx.balance.createMany({ data: ids.map((id) => ({ ledgerAccountId: id, amount: 0 })), skipDuplicates: true });

    const locked = await tx.$queryRaw<{ ledgerAccountId: string; amount: Prisma.Decimal }[]>(
      Prisma.sql`SELECT "ledgerAccountId", "amount" FROM "Balance"
                 WHERE "ledgerAccountId" IN (${Prisma.join(ids)})
                 ORDER BY "ledgerAccountId" FOR UPDATE`,
    );
    const current = new Map(locked.map((r) => [r.ledgerAccountId, D(r.amount.toString())]));

    const next = new Map<string, Decimal>();
    for (const id of ids) {
      const bal = (current.get(id) ?? D(0)).plus(net.get(id)!);
      if (accountKind(id) === 'USER' && bal.isNegative()) {
        throw new ApiException('INSUFFICIENT_FUNDS', `Not enough ${accountAsset(id)}`, 'amount');
      }
      next.set(id, bal);
    }

    const journal = await tx.journal.create({
      data: {
        type: input.type, actor: input.actor, refId: input.refId, idempotencyKey: input.idempotencyKey, note: input.note,
        postings: { create: input.postings.map((p) => ({ ledgerAccountId: p.account, amount: p.amount })) },
      },
      select: { id: true },
    });
    for (const id of ids) {
      await tx.balance.update({
        where: { ledgerAccountId: id },
        data: { amount: next.get(id)!.toFixed(), version: { increment: 1 } },
      });
    }
    return { journalId: journal.id, replayed: false };
  }

  async balanceOf(account: string, tx: Tx | PrismaService = this.prisma): Promise<Decimal> {
    const row = await tx.balance.findUnique({ where: { ledgerAccountId: account } });
    return D(row?.amount.toString() ?? 0);
  }

  /** All asset balances of one user account, keyed by asset symbol. */
  async userBalances(accountId: string): Promise<Map<string, Decimal>> {
    const rows = await this.prisma.balance.findMany({
      where: { ledgerAccount: { kind: 'USER', ownerId: accountId } },
      include: { ledgerAccount: { select: { asset: true } } },
    });
    return new Map(rows.map((r) => [r.ledgerAccount.asset, D(r.amount.toString())]));
  }

  /** Σ user liabilities for an asset — the left side of the solvency invariant (§3.2). */
  async totalUserLiability(asset: string): Promise<Decimal> {
    const r = await this.prisma.balance.aggregate({ _sum: { amount: true }, where: { ledgerAccount: { kind: 'USER', asset } } });
    return D(r._sum.amount?.toString() ?? 0);
  }

  /** Nightly reconcile: rebuild every balance from postings and report drift. */
  async reconcile(): Promise<{ account: string; materialised: string; rebuilt: string }[]> {
    const rows = await this.prisma.$queryRaw<{ account: string; materialised: Prisma.Decimal; rebuilt: Prisma.Decimal }[]>(
      Prisma.sql`SELECT b."ledgerAccountId" AS account, b."amount" AS materialised, COALESCE(SUM(p."amount"), 0) AS rebuilt
                 FROM "Balance" b LEFT JOIN "Posting" p ON p."ledgerAccountId" = b."ledgerAccountId"
                 GROUP BY b."ledgerAccountId", b."amount"
                 HAVING b."amount" <> COALESCE(SUM(p."amount"), 0)`,
    );
    return rows.map((r) => ({ account: r.account, materialised: r.materialised.toString(), rebuilt: r.rebuilt.toString() }));
  }
}

export { ledgerAccount };
