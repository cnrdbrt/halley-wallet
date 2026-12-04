// Dual control (HALLEY-SPEC §8, §11): sensitive actions are requested by one operator and executed
// only when a different one approves. With a single eligible operator (day one, or a dev box) the
// OWNER may approve their own request — that fact is written into the approval and the audit log.
import { Injectable } from '@nestjs/common';
import type { AdminRole, Prisma } from '@prisma/client';
import { z } from 'zod';
import { ALL_ASSETS, D, ledgerAccount as acc, neg, pos, toWire, getAsset } from '@halley/shared';
import { ActivityService } from '../accounts/activity.service';
import { fail } from '../common/api-exception';
import { PrismaService } from '../infra/prisma.service';
import { LedgerService } from '../ledger/ledger.service';
import type { AdminIdentity } from './admin-auth.service';

const APPROVER_ROLES: AdminRole[] = ['OWNER', 'OPS', 'COMPLIANCE'];
const symbols = ALL_ASSETS.map((a) => a.symbol) as [string, ...string[]];

const payloads = {
  LEDGER_ADJUSTMENT: z.object({
    accountId: z.string().uuid(), asset: z.enum(symbols),
    /** Signed: "+25" credits the user, "-25" debits them. */
    amount: z.string().regex(/^[+-]?\d+(\.\d+)?$/), note: z.string().trim().min(5).max(300),
  }),
  RESET_2FA: z.object({ userId: z.string().uuid() }),
};
export type ApprovalAction = keyof typeof payloads;

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly activity: ActivityService,
  ) {}

  async request(action: ApprovalAction, rawPayload: unknown, reason: string, admin: AdminIdentity) {
    const parsed = payloads[action].safeParse(rawPayload);
    if (!parsed.success) return fail('INVALID_REQUEST', parsed.error.issues[0]?.message ?? 'Invalid request', parsed.error.issues[0]?.path.join('.'));
    if (reason.trim().length < 5) return fail('REASON_REQUIRED', 'Say why — it goes in the audit log', 'reason');
    const approval = await this.prisma.approval.create({
      data: { action, payload: parsed.data as Prisma.InputJsonValue, reason: reason.trim(), requestedBy: admin.id, status: 'PENDING' },
    });
    const others = await this.prisma.adminUser.count({ where: { disabled: false, role: { in: APPROVER_ROLES }, id: { not: admin.id } } });
    if (others === 0 && admin.role === 'OWNER') return this.decide(approval.id, admin, true, true);
    return approval;
  }

  async decide(id: string, admin: AdminIdentity, approve: boolean, selfApproved = false) {
    if (!APPROVER_ROLES.includes(admin.role)) return fail('FORBIDDEN', `Your role (${admin.role}) can’t decide approvals`, undefined, 403);
    const current = await this.prisma.approval.findUnique({ where: { id } });
    if (!current) return fail('NOT_FOUND', 'Approval not found', undefined, 404);
    if (current.requestedBy === admin.id && !selfApproved) return fail('SAME_OPERATOR', 'A different operator has to decide this one', undefined, 409);

    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.approval.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: approve ? 'APPROVED' : 'REJECTED', approvedBy: selfApproved ? `${admin.id} (single operator)` : admin.id, decidedAt: new Date() },
      });
      if (claimed.count !== 1) return fail('ALREADY_DECIDED', 'That request was already decided', undefined, 409);
      if (approve) await this.execute(tx, current.action as ApprovalAction, current.payload, id, current.reason);
      return tx.approval.findUniqueOrThrow({ where: { id } });
    }, { timeout: 15_000 });
  }

  private async execute(tx: Prisma.TransactionClient, action: ApprovalAction, payload: unknown, approvalId: string, reason: string) {
    if (action === 'RESET_2FA') {
      const { userId } = payloads.RESET_2FA.parse(payload);
      await tx.user.update({ where: { id: userId }, data: { twofaMethod: null, totpSecretEnc: null, totpPendingEnc: null } });
      await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      return;
    }
    const p = payloads.LEDGER_ADJUSTMENT.parse(payload);
    const account = await tx.account.findUnique({ where: { id: p.accountId } });
    if (!account) return fail('NOT_FOUND', 'Account not found', undefined, 404);
    const credit = !p.amount.startsWith('-');
    const amount = toWire(p.amount.replace(/^[+-]/, ''), getAsset(p.asset).decimals);
    if (D(amount).lte(0)) return fail('INVALID_AMOUNT', 'Amount must not be zero', 'amount');
    // The other side is SUSPENSE: an adjustment is an admission that the books and reality differ,
    // and finance has to clear that account against something real.
    await this.ledger.post({
      type: 'ADJUSTMENT', actor: `approval:${approvalId}`, refId: approvalId, idempotencyKey: `approval:${approvalId}`, note: `${p.note} — ${reason}`,
      postings: [
        { account: acc.user(account.id, p.asset), amount: credit ? pos(amount) : neg(amount) },
        { account: acc.suspense(p.asset), amount: credit ? neg(amount) : pos(amount) },
      ],
    }, tx);
    await this.activity.add(tx, {
      accountId: account.id, type: credit ? 'DEPOSIT' : 'WITHDRAWAL', status: 'DONE', direction: credit ? 1 : -1, asset: p.asset, amount, refId: approvalId,
      title: 'Adjustment by Halley', sub: p.note.slice(0, 60), detail: { accountName: account.name, method: 'Manual adjustment', reference: approvalId.slice(0, 8).toUpperCase() },
    });
  }
}
