import { Injectable } from '@nestjs/common';
import type { Activity, ActivityStatus, ActivityType, Prisma } from '@prisma/client';
import type { ActivityDetail, ActivityItem, AssetSymbol } from '@halley/shared';
import { EventsService } from '../infra/events.service';
import { PrismaService } from '../infra/prisma.service';
import type { Tx } from '../ledger/ledger.service';

export interface NewActivity {
  accountId: string;
  type: ActivityType;
  title: string;
  sub: string;
  amount: string;
  asset: string;
  direction: 1 | -1;
  status: ActivityStatus;
  detail: ActivityDetail;
  refId?: string;
  createdAt?: Date;
}

/** Strip trailing zeros from DECIMAL(38,18) so "300.000000000000000000" reads "300". */
const plain = (d: Prisma.Decimal) => d.toFixed();

@Injectable()
export class ActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {}

  add(tx: Tx | PrismaService, a: NewActivity): Promise<Activity> {
    return tx.activity.create({ data: { ...a, detail: a.detail as unknown as Prisma.InputJsonValue } });
  }

  async setStatus(tx: Tx | PrismaService, id: string, status: ActivityStatus) {
    await tx.activity.update({ where: { id }, data: { status } });
  }

  toItem(row: Activity): ActivityItem {
    return {
      id: row.id, accountId: row.accountId, type: row.type, title: row.title, sub: row.sub, amount: plain(row.amount),
      asset: row.asset as AssetSymbol, direction: row.direction > 0 ? 1 : -1, status: row.status,
      ts: row.createdAt.getTime(), detail: row.detail as unknown as ActivityDetail,
    };
  }

  async listForAccount(accountId: string, cursor?: string): Promise<ActivityItem[]> {
    const rows = await this.prisma.activity.findMany({
      where: { accountId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return rows.map((r) => this.toItem(r));
  }

  /** Tell the owner's open sockets that money moved. Call after the transaction commits. */
  notify(userId: string, accountId: string, activityId?: string) {
    if (activityId) this.events.toUser(userId, { type: 'activity.created', accountId, activityId });
    this.events.toUser(userId, { type: 'balance.updated', accountId });
  }
}
