import { Inject, Injectable } from '@nestjs/common';
import type { Account, AccountKind } from '@prisma/client';
import {
  ALL_ASSETS, CHAINS, D, MIN_DEPOSIT, isCrypto, type AccountSummary, type BalanceRow, type ChainId, type DepositAddress,
} from '@halley/shared';
import { HdService } from '../chains/hd.service';
import { CONFIG, type Config } from '../config';
import { fail } from '../common/api-exception';
import { ChainsService } from '../chains/chains.service';
import { PrismaService } from '../infra/prisma.service';
import { LedgerService, type Tx } from '../ledger/ledger.service';
import { PricingService } from '../pricing/pricing.service';

@Injectable()
export class AccountsService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly pricing: PricingService,
    private readonly chains: ChainsService,
    private readonly hd: HdService,
  ) {}

  /** Every account-scoped route goes through here: a foreign id looks exactly like a missing one. */
  async owned(userId: string, accountId: string): Promise<Account> {
    const a = await this.prisma.account.findFirst({ where: { id: accountId, userId } });
    return a ?? fail('NOT_FOUND', 'Account not found', undefined, 404);
  }

  async createIn(tx: Tx, userId: string, name: string, kind: AccountKind): Promise<Account> {
    const last = await tx.account.findFirst({ where: { userId }, orderBy: { index: 'desc' }, select: { index: true } });
    return tx.account.create({ data: { userId, name, kind, index: (last?.index ?? -1) + 1 } });
  }

  async summary(a: Account): Promise<AccountSummary> {
    const balances = await this.ledger.userBalances(a.id);
    let total = D(0);
    for (const [asset, amount] of balances) total = total.plus(amount.mul(this.pricing.priceOrZero(asset as never)));
    return { id: a.id, name: a.name, kind: a.kind, totalUsd: total.toDecimalPlaces(2).toFixed() };
  }

  async list(userId: string): Promise<AccountSummary[]> {
    const accounts = await this.prisma.account.findMany({ where: { userId }, orderBy: { index: 'asc' } });
    return Promise.all(accounts.map((a) => this.summary(a)));
  }

  async create(userId: string, name: string): Promise<AccountSummary> {
    const a = await this.prisma.$transaction(async (tx) => {
      const count = await tx.account.count({ where: { userId } });
      if (count >= 20) fail('TOO_MANY_ACCOUNTS', 'You’ve reached the account limit');
      return this.createIn(tx, userId, name.trim().slice(0, 40) || `Account ${count + 1}`, 'SUB');
    });
    return this.summary(a);
  }

  async rename(userId: string, accountId: string, name: string): Promise<AccountSummary> {
    await this.owned(userId, accountId);
    const n = name.trim().slice(0, 40);
    if (!n) fail('INVALID_NAME', 'Enter a name', 'name');
    return this.summary(await this.prisma.account.update({ where: { id: accountId }, data: { name: n } }));
  }

  async balances(userId: string, accountId: string): Promise<BalanceRow[]> {
    await this.owned(userId, accountId);
    const balances = await this.ledger.userBalances(accountId);
    return ALL_ASSETS.map((a) => {
      const amount = balances.get(a.symbol) ?? D(0);
      const price = this.pricing.priceOrZero(a.symbol);
      return {
        asset: a.symbol, kind: a.kind, amount: amount.toFixed(), price: D(price).toSignificantDigits(12).toFixed(),
        change24h: this.pricing.change24h(a.symbol), valueUsd: amount.mul(price).toDecimalPlaces(2).toFixed(),
      };
    });
  }

  /** Stable per (account, chain) — §3.6. Derived on first request from a globally unique HD index. */
  async depositAddress(userId: string, accountId: string, asset: string, chain: string): Promise<DepositAddress> {
    const a = await this.owned(userId, accountId);
    if (!isCrypto(asset) || !(chain in CHAINS) || !this.chains.chainsFor(asset).includes(chain as ChainId)) {
      return fail('UNSUPPORTED_CHAIN', `${asset} isn’t available on that network`);
    }
    const c = CHAINS[chain as ChainId];
    const adapter = this.chains.get(c.id);

    let row = await this.prisma.depositAddress.findUnique({ where: { accountId_chain: { accountId: a.id, chain: c.id } } });
    if (!row) {
      const hdIndex = await this.hd.next(c.id, 'deposit');
      const address = await adapter.derive('deposit', hdIndex);
      // Two tabs asking at once: the unique (accountId, chain) key picks a winner, the loser's index is simply skipped.
      row = await this.prisma.depositAddress
        .create({ data: { accountId: a.id, chain: c.id, address, hdIndex } })
        .catch(() => this.prisma.depositAddress.findUniqueOrThrow({ where: { accountId_chain: { accountId: a.id, chain: c.id } } }));
    }

    const label = adapter.net?.label ?? c.name;
    const tail = this.config.isMock
      ? 'Demo address — don’t send real funds.'
      : `Minimum ${MIN_DEPOSIT[asset]} ${asset}; smaller deposits are not credited.${adapter.net?.mode === 'testnet' ? ' TESTNET — do not send real coins.' : ''}`;
    return {
      address: row.address, chain: c.id, standard: c.standard,
      note: `Send only ${asset} on ${label} (${c.standard}) to this address. It credits your ${a.name} balance once confirmed. ${tail}`,
    };
  }
}
