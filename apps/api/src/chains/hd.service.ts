import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ChainId, KeyRole } from '@halley/shared';
import { PrismaService } from '../infra/prisma.service';
import type { Tx } from '../ledger/ledger.service';

/** Hands out HD indexes. Global per (chain, role), so two users can never be given the same key. */
@Injectable()
export class HdService {
  constructor(private readonly prisma: PrismaService) {}

  async next(chain: ChainId, role: KeyRole, tx: Tx | PrismaService = this.prisma): Promise<number> {
    // Index 0 of every role is reserved (the hot wallet is hot/0, and deposit/0 + outbound/0 are the
    // well-known default wallet paths), so counters start at 1 — or after the highest index already
    // in use, for databases that predate the counter.
    const table = role === 'outbound' ? Prisma.sql`"OutboundAddress"` : Prisma.sql`"DepositAddress"`;
    const rows = await tx.$queryRaw<{ next: number }[]>(Prisma.sql`
      INSERT INTO "HdCounter" ("chain", "role", "next")
      VALUES (${chain}, ${role}, (SELECT COALESCE(MAX("hdIndex"), 0) + 2 FROM ${table} WHERE "chain" = ${chain}))
      ON CONFLICT ("chain", "role") DO UPDATE SET "next" = "HdCounter"."next" + 1
      RETURNING "next"`);
    return rows[0].next - 1;
  }
}
