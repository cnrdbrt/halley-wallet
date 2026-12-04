import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { D, ledgerAccount as acc, neg, pos, type HalleyCard, type HalleyCardPan } from '@halley/shared';
import { AccountsService } from '../accounts/accounts.service';
import { ActivityService } from '../accounts/activity.service';
import { fail } from '../common/api-exception';
import { CONFIG, type Config } from '../config';
import { EventsService } from '../infra/events.service';
import { PrismaService } from '../infra/prisma.service';
import { RedisService } from '../infra/redis.service';
import { LedgerService } from '../ledger/ledger.service';
import {
  CCM_BINS, DEFAULT_VIRTUAL_BIN, ISSUE_PHYSICAL_USD, ISSUE_VIRTUAL_USD, LOAD_FEE_BPS, TOPUP_MAX_USD, TOPUP_MIN_USD, binOf,
} from './catalog';
import { CcmClient } from './ccm.client';

const SECRET_KEY = 'ccm_webhook_signing_secret';
const HOOK_ID_KEY = 'ccm_webhook_id';

@Injectable()
export class CardsService implements OnModuleInit {
  private readonly log = new Logger('Cards');
  readonly ccm: CcmClient;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly accounts: AccountsService,
    private readonly ledger: LedgerService,
    private readonly activity: ActivityService,
    private readonly events: EventsService,
  ) {
    this.ccm = new CcmClient(config.CRYPTOCARDIUM_API_URL, config.CRYPTOCARDIUM_API_KEY ?? '');
  }

  get live() {
    return this.config.features.cards && this.ccm.enabled;
  }

  catalog() {
    return {
      provider: this.ccm.enabled ? 'cryptocardium' as const : 'mock' as const,
      issueVirtualUsd: ISSUE_VIRTUAL_USD,
      loadFeeBps: LOAD_FEE_BPS,
      topupMinUsd: TOPUP_MIN_USD,
      bins: CCM_BINS.map((b) => ({ ...b })),
    };
  }

  async onModuleInit() {
    if (!this.ccm.enabled) return;
    const url = this.config.CRYPTOCARDIUM_WEBHOOK_URL;
    if (!url) {
      this.log.warn('CRYPTOCARDIUM_API_KEY set but CRYPTOCARDIUM_WEBHOOK_URL empty — no HMAC events');
      return;
    }
    try {
      const existing = await this.prisma.setting.findUnique({ where: { key: HOOK_ID_KEY } });
      if (existing) return;
      const out = await this.ccm.createWebhook(
        { url, events: ['*'], description: 'Halley wallet' },
        `wh:${url}`,
      );
      const secret = String(out.signing_secret ?? '');
      const id = String(out.id ?? 'ccm-hook');
      if (secret) {
        await this.prisma.setting.upsert({
          where: { key: SECRET_KEY }, create: { key: SECRET_KEY, value: secret, updatedBy: 'boot' },
          update: { value: secret, updatedBy: 'boot' },
        });
      }
      await this.prisma.setting.upsert({
        where: { key: HOOK_ID_KEY }, create: { key: HOOK_ID_KEY, value: id, updatedBy: 'boot' },
        update: { value: id, updatedBy: 'boot' },
      });
      this.log.log(`CCM webhook registered → ${url}`);
    } catch (e) {
      this.log.warn(`webhook register: ${(e as Error).message}`);
    }
  }

  async list(userId: string, accountId: string): Promise<HalleyCard[]> {
    await this.accounts.owned(userId, accountId);
    const rows = await this.prisma.card.findMany({ where: { accountId, userId }, orderBy: { createdAt: 'desc' } });
    return Promise.all(rows.map((r) => this.hydrate(r)));
  }

  async get(userId: string, id: string): Promise<HalleyCard> {
    const row = await this.owned(userId, id);
    return this.hydrate(row);
  }

  async issue(userId: string, body: { accountId: string; bin?: string; type?: 'virtual' | 'physical'; loadUsd?: string }, idem: string) {
    if (!this.live) fail('CARD_RAIL_OFF', 'Cards are not available on this instance', undefined, 503);
    const account = await this.accounts.owned(userId, body.accountId);
    const type = body.type ?? 'virtual';
    const bin = body.bin ?? (type === 'physical' ? '448585' : DEFAULT_VIRTUAL_BIN);
    const spec = binOf(bin);
    if (!spec) return fail('UNKNOWN_BIN', 'Unknown card BIN');
    if (spec.type !== type) return fail('BIN_TYPE', `${spec.name} is ${spec.type} only`);
    const loadUsd = D(body.loadUsd || '0');
    if (loadUsd.lt(0)) fail('INVALID_AMOUNT', 'Enter a load amount', 'loadUsd');
    const issueUsd = D(type === 'physical' ? ISSUE_PHYSICAL_USD : ISSUE_VIRTUAL_USD);
    const fee = loadUsd.mul(LOAD_FEE_BPS).div(10_000);
    const charge = issueUsd.plus(loadUsd).plus(fee);
    const issueIdem = `ccm-issue:${idem}`;

    await this.debitUsdt(userId, account.id, charge, idem, 'CARD_ISSUE', `issue ${bin}`);
    let remote: Record<string, unknown>;
    try {
      remote = await this.ccm.issueCard({
        type, bin,
        ...(loadUsd.gt(0) ? { load_usd: Number(loadUsd.toFixed(2)) } : {}),
        wallet_provision: type === 'virtual' ? ['apple_pay', 'google_pay'] : undefined,
      }, issueIdem);
    } catch (e) {
      await this.creditUsdt(userId, account.id, charge, `${idem}:refund`, 'issue refund');
      throw e;
    }
    const ext = String(remote.id ?? '');
    if (!ext) {
      await this.creditUsdt(userId, account.id, charge, `${idem}:refund-noid`, 'issue refund');
      fail('CARD_RAIL_ERROR', 'Card rail returned no id', undefined, 502);
    }
    const row = await this.prisma.card.create({
      data: {
        userId, accountId: account.id, provider: 'cryptocardium', externalId: ext,
        bin: String(remote.bin ?? bin), last4: String(remote.last4 ?? '0000'),
        brand: String(remote.brand ?? spec.brand), type: String(remote.type ?? type),
        status: String(remote.status ?? 'active'),
        walletApple: wallet(remote, 'apple_pay'), walletGoogle: wallet(remote, 'google_pay'),
      },
    });
    const item = await this.activity.add(this.prisma, {
      accountId: account.id, type: 'CARD', status: 'DONE', direction: -1, asset: 'USDT', amount: charge.toFixed(),
      title: type === 'physical' ? 'Physical card' : 'Virtual card',
      sub: `•••• ${row.last4} · ${spec.name}`,
      detail: { accountName: account.name }, refId: row.id,
    });
    this.activity.notify(userId, account.id, item.id);
    this.events.toUser(userId, { type: 'card.updated', accountId: account.id, cardId: row.id });
    return this.hydrate(row, remote);
  }

  async load(userId: string, id: string, amountUsd: string, idem: string) {
    if (!this.live) fail('CARD_RAIL_OFF', 'Cards are not available on this instance', undefined, 503);
    const row = await this.owned(userId, id);
    const amount = D(amountUsd);
    if (amount.lte(0)) fail('INVALID_AMOUNT', 'Enter an amount', 'amountUsd');
    const fee = amount.mul(LOAD_FEE_BPS).div(10_000);
    const charge = amount.plus(fee);
    await this.debitUsdt(userId, row.accountId, charge, idem, 'CARD_LOAD', `load ${row.last4}`);
    let remote: Record<string, unknown>;
    try {
      remote = await this.ccm.load(row.externalId, Number(amount.toFixed(2)), `ccm-load:${idem}`);
    } catch (e) {
      await this.creditUsdt(userId, row.accountId, charge, `${idem}:refund`, 'load refund');
      throw e;
    }
    const item = await this.activity.add(this.prisma, {
      accountId: row.accountId, type: 'CARD', status: 'DONE', direction: -1, asset: 'USDT', amount: charge.toFixed(),
      title: 'Card load', sub: `•••• ${row.last4}`,
      detail: { accountName: '' }, refId: row.id,
    });
    this.activity.notify(userId, row.accountId, item.id);
    return {
      cardId: row.id,
      loadedUsd: String(remote.loaded_usd ?? amount.toFixed(2)),
      chargedUsd: charge.toFixed(2),
      newCardBalanceUsd: String(remote.new_card_balance_usd ?? ''),
    };
  }

  async unload(userId: string, id: string, amountUsd: string | undefined, idem: string) {
    if (!this.live) fail('CARD_RAIL_OFF', 'Cards are not available on this instance', undefined, 503);
    const row = await this.owned(userId, id);
    const live = await this.ccm.getCard(row.externalId);
    const bal = D(String(live.balance_usd ?? '0'));
    const amount = amountUsd ? D(amountUsd) : bal;
    if (amount.lte(0)) fail('INVALID_AMOUNT', 'Nothing to unload', 'amountUsd');
    await this.ccm.unload(row.externalId, Number(amount.toFixed(2)), `ccm-unload:${idem}`);
    await this.creditUsdt(userId, row.accountId, amount, idem, 'card unload');
    const item = await this.activity.add(this.prisma, {
      accountId: row.accountId, type: 'CARD', status: 'DONE', direction: 1, asset: 'USDT', amount: amount.toFixed(),
      title: 'Card unload', sub: `•••• ${row.last4}`,
      detail: { accountName: '' }, refId: row.id,
    });
    this.activity.notify(userId, row.accountId, item.id);
    return { cardId: row.id, unloadedUsd: amount.toFixed(2) };
  }

  async freeze(userId: string, id: string, frozen: boolean, idem: string) {
    if (!this.live) fail('CARD_RAIL_OFF', 'Cards are not available on this instance', undefined, 503);
    const row = await this.owned(userId, id);
    if (frozen) await this.ccm.freeze(row.externalId, `ccm-fz:${idem}`);
    else await this.ccm.unfreeze(row.externalId, `ccm-uf:${idem}`);
    const status = frozen ? 'frozen' : 'active';
    const updated = await this.prisma.card.update({ where: { id: row.id }, data: { status } });
    this.events.toUser(userId, { type: 'card.updated', accountId: row.accountId, cardId: row.id });
    return this.hydrate(updated);
  }

  async cancel(userId: string, id: string, idem: string) {
    if (!this.live) fail('CARD_RAIL_OFF', 'Cards are not available on this instance', undefined, 503);
    const row = await this.owned(userId, id);
    await this.ccm.cancel(row.externalId, `ccm-cancel:${idem}`);
    const updated = await this.prisma.card.update({ where: { id: row.id }, data: { status: 'cancelled' } });
    return this.hydrate(updated);
  }

  async pan(userId: string, id: string): Promise<HalleyCardPan> {
    if (!this.live) fail('CARD_RAIL_OFF', 'Cards are not available on this instance', undefined, 503);
    const row = await this.owned(userId, id);
    const ok = await this.redis.allow(`rl:pan:${userId}`, 5, 3600);
    if (!ok) fail('RATE_LIMITED', 'Too many PAN reveals — try later', undefined, 429);
    const p = await this.ccm.revealPan(row.externalId);
    return {
      pan: String(p.pan ?? ''),
      cvv: String(p.cvv ?? ''),
      expiresAt: String(p.expires_at ?? ''),
      auditId: String(p.audit_id ?? ''),
    };
  }

  async transactions(userId: string, id: string) {
    if (!this.live) fail('CARD_RAIL_OFF', 'Cards are not available on this instance', undefined, 503);
    const row = await this.owned(userId, id);
    const raw = await this.ccm.transactions(row.externalId);
    const data = Array.isArray(raw.data) ? raw.data : Array.isArray(raw) ? raw : [];
    return data;
  }

  async railStatus() {
    if (!this.ccm.enabled) return { configured: false };
    const [health, balance, limits] = await Promise.allSettled([this.ccm.health(), this.ccm.balance(), this.ccm.limits()]);
    return {
      configured: true,
      health: health.status === 'fulfilled' ? health.value : { error: String((health as PromiseRejectedResult).reason?.message) },
      balance: balance.status === 'fulfilled' ? balance.value : { error: 'unavailable' },
      limits: limits.status === 'fulfilled' ? limits.value : { error: 'unavailable' },
    };
  }

  async createTopup(amountUsd: number, idem: string) {
    if (!this.ccm.enabled) fail('CARD_RAIL_OFF', 'Card rail is not configured', undefined, 503);
    if (amountUsd < TOPUP_MIN_USD || amountUsd > TOPUP_MAX_USD) {
      fail('AMOUNT_OUT_OF_RANGE', `Top-up must be between $${TOPUP_MIN_USD} and $${TOPUP_MAX_USD}`, 'amountUsd');
    }
    return this.ccm.createTopup({ asset: 'USDT', chain: 'tron', amount_usd: amountUsd }, idem);
  }

  async ingestWebhook(rawBody: string, sigHeader: string | undefined, eventId: string | undefined) {
    const secret = await this.signingSecret();
    if (secret && !verifyCcmSig(rawBody, sigHeader ?? '', secret)) fail('WEBHOOK_SIG', 'Bad signature', undefined, 401);
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(rawBody) as Record<string, unknown>; } catch { fail('BAD_JSON', 'Invalid JSON'); }
    const id = eventId || String(body.id ?? body.event_id ?? '') || `h${randomBytes(8).toString('hex')}`;
    const type = String(body.type ?? body.event ?? 'unknown');
    const prior = await this.prisma.cardWebhookEvent.findUnique({ where: { id } });
    if (prior) return { ok: true, duplicate: true };
    await this.prisma.cardWebhookEvent.create({ data: { id, type, payload: body as object } });
    const data = (body.data && typeof body.data === 'object' ? body.data : body) as Record<string, unknown>;
    const ext = String(data.card_id ?? data.id ?? '');
    if (ext.startsWith('card_') || type.startsWith('card.')) {
      const row = await this.prisma.card.findUnique({ where: { externalId: ext } });
      if (row) {
        const next = mapStatus(type, row.status);
        if (next !== row.status) await this.prisma.card.update({ where: { id: row.id }, data: { status: next } });
        this.events.toUser(row.userId, { type: 'card.updated', accountId: row.accountId, cardId: row.id });
        this.events.toUser(row.userId, { type: 'balance.updated', accountId: row.accountId });
      }
    }
    return { ok: true };
  }

  private async signingSecret() {
    if (this.config.CRYPTOCARDIUM_SIGNING_SECRET) return this.config.CRYPTOCARDIUM_SIGNING_SECRET;
    const row = await this.prisma.setting.findUnique({ where: { key: SECRET_KEY } });
    return typeof row?.value === 'string' ? row.value : null;
  }

  private async owned(userId: string, id: string) {
    const row = await this.prisma.card.findFirst({ where: { id, userId } });
    if (!row) return fail('NOT_FOUND', 'Card not found', undefined, 404);
    return row;
  }

  private async hydrate(row: { id: string; accountId: string; externalId: string; last4: string; bin: string; brand: string; type: string; status: string; walletApple: string | null; walletGoogle: string | null; createdAt: Date }, remote?: Record<string, unknown>): Promise<HalleyCard> {
    let balanceUsd = '0';
    let apple = (row.walletApple as HalleyCard['applePay']) ?? null;
    let google = (row.walletGoogle as HalleyCard['googlePay']) ?? null;
    let status = row.status as HalleyCard['status'];
    if (this.ccm.enabled) {
      try {
        const r = remote ?? await this.ccm.getCard(row.externalId);
        balanceUsd = String(r.balance_usd ?? '0');
        apple = wallet(r, 'apple_pay');
        google = wallet(r, 'google_pay');
        if (typeof r.status === 'string') status = r.status as HalleyCard['status'];
      } catch { /* last4/status from disk */ }
    }
    return {
      id: row.id, accountId: row.accountId, last4: row.last4, bin: row.bin,
      brand: row.brand === 'mastercard' ? 'mastercard' : 'visa',
      type: row.type === 'physical' ? 'physical' : 'virtual',
      status, balanceUsd, applePay: apple, googlePay: google, createdAt: row.createdAt.getTime(),
    };
  }

  private async debitUsdt(userId: string, accountId: string, amount: ReturnType<typeof D>, idem: string, note: string, _label: string) {
    await this.ledger.post({
      type: 'ADJUSTMENT', actor: `user:${userId}`, refId: idem, idempotencyKey: idem, note,
      postings: [
        { account: acc.user(accountId, 'USDT'), amount: neg(amount.toFixed()) },
        { account: acc.treasury('USDT'), amount: pos(amount.toFixed()) },
      ],
    });
  }

  private async creditUsdt(userId: string, accountId: string, amount: ReturnType<typeof D>, idem: string, note: string) {
    await this.ledger.post({
      type: 'ADJUSTMENT', actor: `user:${userId}`, refId: idem, idempotencyKey: idem, note,
      postings: [
        { account: acc.user(accountId, 'USDT'), amount: pos(amount.toFixed()) },
        { account: acc.treasury('USDT'), amount: neg(amount.toFixed()) },
      ],
    });
  }
}

function wallet(remote: Record<string, unknown>, which: 'apple_pay' | 'google_pay'): HalleyCard['applePay'] {
  const w = remote.wallet as Record<string, string> | undefined;
  const v = w?.[which];
  if (v === 'ready' || v === 'pending' || v === 'unsupported') return v;
  return null;
}

function mapStatus(event: string, cur: string) {
  if (event === 'card.frozen') return 'frozen';
  if (event === 'card.unfrozen' || event === 'card.issued' || event === 'card.loaded') return 'active';
  if (event === 'card.cancelled') return 'cancelled';
  return cur;
}

export function verifyCcmSig(rawBody: string, sigHeader: string, secret: string) {
  const parts = Object.fromEntries(sigHeader.split(',').map((s) => {
    const i = s.indexOf('=');
    return [s.slice(0, i).trim(), s.slice(i + 1).trim()];
  }));
  const t = parts.t;
  const v1 = parts.v1;
  if (!t || !v1) return false;
  const age = Math.abs(Date.now() / 1000 - Number(t));
  if (!Number.isFinite(Number(t)) || age > 300) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  const a = Buffer.from(v1, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
