import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { D, totpCode, validateAddress, type AccountSummary, type BalanceRow } from '@halley/shared';
import { createApp } from '../src/bootstrap';
import { PrismaService } from '../src/infra/prisma.service';
import { RedisService } from '../src/infra/redis.service';
import { LedgerService, ledgerAccount as acc } from '../src/ledger/ledger.service';

let app: INestApplication;
let prisma: PrismaService;
let redis: RedisService;
let ledger: LedgerService;
const http = () => request(app.getHttpServer());

const handle = () => 'u' + randomUUID().replace(/-/g, '').slice(0, 12);
const PASSWORD = 'correct horse battery';
const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

interface Session {
  handle: string;
  access: string;
  recoveryCode: string;
  cookie: string[];
  main: AccountSummary;
  savings: AccountSummary;
}

async function signup(): Promise<Session> {
  const h = handle();
  const res = await http().post('/auth/signup/password').send({ userHandle: h, password: PASSWORD }).expect(201);
  const accounts = await http().get('/accounts').set('Authorization', `Bearer ${res.body.access}`).expect(200);
  return {
    handle: h, access: res.body.access, recoveryCode: res.body.recoveryCode, cookie: res.get('Set-Cookie') ?? [],
    main: accounts.body[0], savings: accounts.body[1],
  };
}
const auth = (s: { access: string }) => ({ Authorization: `Bearer ${s.access}` });
const balanceOf = async (s: Session, accountId: string, asset: string) => {
  const res = await http().get(`/accounts/${accountId}/balances`).set(auth(s)).expect(200);
  return (res.body as BalanceRow[]).find((b) => b.asset === asset)!.amount;
};
const waitFor = async (check: () => Promise<boolean>, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('timed out waiting for condition');
};

beforeAll(async () => {
  app = await createApp();
  await app.init();
  prisma = app.get(PrismaService);
  redis = app.get(RedisService);
  ledger = app.get(LedgerService);
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  // Every request comes from 127.0.0.1, so clear the per-IP login limiter between tests.
  const keys = await redis.client.keys('rl:*');
  if (keys.length) await redis.client.del(...keys);
});

describe('auth', () => {
  it('signs up with demo balances, a recovery code and an HttpOnly refresh cookie', async () => {
    const s = await signup();
    expect(s.recoveryCode).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    expect(s.cookie.join(';')).toMatch(/halley_refresh=.*HttpOnly/i);
    expect(s.main.name).toBe('Main');
    expect(await balanceOf(s, s.main.id, 'USDT')).toBe('3200');
    expect(await balanceOf(s, s.savings.id, 'USD')).toBe('400');
    const activity = await http().get(`/accounts/${s.main.id}/activity`).set(auth(s)).expect(200);
    expect(activity.body).toHaveLength(5);
  });

  it('stores only hashes of the password and recovery code', async () => {
    const s = await signup();
    const u = await prisma.user.findUniqueOrThrow({ where: { userHandle: s.handle } });
    expect(u.passwordHash).toMatch(/^\$argon2id\$/);
    expect(u.recoveryCodeHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(u)).not.toContain(s.recoveryCode.replace(/-/g, ''));
  });

  it('rejects bad input, duplicate handles and unauthenticated calls with the spec error shape', async () => {
    const weak = await http().post('/auth/signup/password').send({ userHandle: handle(), password: 'short' }).expect(400);
    expect(weak.body).toEqual({ error: { code: 'WEAK_PASSWORD', message: 'Use at least 8 characters', field: 'password' } });
    const s = await signup();
    const dup = await http().post('/auth/signup/password').send({ userHandle: s.handle.toUpperCase(), password: PASSWORD }).expect(400);
    expect(dup.body.error.code).toBe('HANDLE_TAKEN');
    const anon = await http().get('/me').expect(401);
    expect(anon.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('logs in, rotates refresh tokens (old one dies), and logout cuts access immediately', async () => {
    const s = await signup();
    const bad = await http().post('/auth/login/password').send({ userHandle: s.handle, password: 'nope-nope-nope' }).expect(401);
    const ghost = await http().post('/auth/login/password').send({ userHandle: 'nobody.here', password: PASSWORD }).expect(401);
    expect(bad.body).toEqual(ghost.body);

    const login = await http().post('/auth/login/password').send({ userHandle: s.handle, password: PASSWORD }).expect(200);
    expect(login.body.twofaRequired).toBe(false);
    const cookie1 = login.get('Set-Cookie')!;
    const refreshed = await http().post('/auth/refresh').set('Cookie', cookie1).expect(200);
    await http().get('/me').set(auth(refreshed.body)).expect(200);
    await http().post('/auth/refresh').set('Cookie', cookie1).expect(401); // replayed token

    await http().post('/auth/logout').set('Cookie', refreshed.get('Set-Cookie')!).expect(204);
    await http().get('/me').set(auth(refreshed.body)).expect(401); // JWT still unexpired, session revoked
  });

  it('rate-limits password guessing per IP', async () => {
    const s = await signup();
    for (let i = 0; i < 5; i++) await http().post('/auth/login/password').send({ userHandle: s.handle, password: 'wrong-' + i });
    const res = await http().post('/auth/login/password').send({ userHandle: s.handle, password: PASSWORD }).expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('recovers exactly once, rotates the code, clears 2FA and kills other sessions', async () => {
    const s = await signup();
    await http().post('/auth/recover').send({ recoveryCode: 'AAAA-BBBB-CCCC-DDDD' }).expect(400);
    const { body } = await http().post('/auth/recover').send({ recoveryCode: s.recoveryCode.toLowerCase() }).expect(200);
    const next = await http().post('/auth/recover/password').send({ resetToken: body.resetToken, password: 'brand new password' }).expect(200);
    expect(next.body.recoveryCode).not.toBe(s.recoveryCode);
    await http().get('/me').set(auth(s)).expect(401); // pre-recovery session is gone
    await http().post('/auth/recover').send({ recoveryCode: s.recoveryCode }).expect(400); // single use
    await http().post('/auth/recover/password').send({ resetToken: body.resetToken, password: 'another password' }).expect(400);
    await http().post('/auth/login/password').send({ userHandle: s.handle, password: 'brand new password' }).expect(200);
  });

  it('enforces TOTP at login and burns the challenge after 5 bad codes', async () => {
    const s = await signup();
    const setup = await http().post('/security/totp/setup').set(auth(s)).expect(200);
    await http().post('/security/totp/enable').set(auth(s)).send({ code: '000000' }).expect(400);
    await http().post('/security/totp/enable').set(auth(s)).send({ code: totpCode(setup.body.secret) }).expect(204);
    const stored = await prisma.user.findUniqueOrThrow({ where: { userHandle: s.handle } });
    expect(Buffer.from(stored.totpSecretEnc!).toString('utf8')).not.toContain(setup.body.secret); // encrypted at rest

    const login = await http().post('/auth/login/password').send({ userHandle: s.handle, password: PASSWORD }).expect(200);
    expect(login.body).toMatchObject({ twofaRequired: true, twofaMethod: 'TOTP' });
    expect(login.body.access).toBeUndefined();
    await http().post('/auth/2fa/verify').send({ challengeId: login.body.challengeId, code: '123456' }).expect(400);
    const ok = await http().post('/auth/2fa/verify').send({ challengeId: login.body.challengeId, code: totpCode(setup.body.secret) }).expect(200);
    await http().get('/me').set(auth(ok.body)).expect(200);

    const again = await http().post('/auth/login/password').send({ userHandle: s.handle, password: PASSWORD }).expect(200);
    for (let i = 0; i < 5; i++) await http().post('/auth/2fa/verify').send({ challengeId: again.body.challengeId, code: '111111' });
    const burned = await http().post('/auth/2fa/verify').send({ challengeId: again.body.challengeId, code: totpCode(setup.body.secret) }).expect(400);
    expect(burned.body.error.code).toBe('TOO_MANY_ATTEMPTS');
  });

  it('signs up and logs in through Telegram (mock bot)', async () => {
    const start = await http().post('/auth/signup/telegram/start').expect(201);
    const done = await http().post('/auth/signup/telegram/verify').send({ linkCode: start.body.linkCode, code: '123456' }).expect(201);
    const me = await http().get('/me').set(auth(done.body)).expect(200);
    expect(me.body).toMatchObject({ authMethod: 'TELEGRAM', telegramUsername: done.body.telegramUsername });
    await http().post('/auth/signup/telegram/verify').send({ linkCode: start.body.linkCode, code: '123456' }).expect(400); // link is single use

    const send = await http().post('/auth/login/telegram/send').send({ telegramUsername: '@' + done.body.telegramUsername }).expect(200);
    await http().post('/auth/login/telegram/verify').send({ challengeId: send.body.challengeId, code: '654321' }).expect(200);
    const ghost = await http().post('/auth/login/telegram/send').send({ telegramUsername: 'ghost_user' }).expect(200);
    await http().post('/auth/login/telegram/verify').send({ challengeId: ghost.body.challengeId, code: '654321' }).expect(400);
  });

  it('keeps accounts private to their owner', async () => {
    const a = await signup();
    const b = await signup();
    await http().get(`/accounts/${a.main.id}/balances`).set(auth(b)).expect(404);
    await http().patch(`/accounts/${a.main.id}`).set(auth(b)).send({ name: 'mine now' }).expect(404);
    const q = await http().post('/quotes').set(auth(b)).send({ accountId: a.main.id, fromAsset: 'USDT', toAsset: 'USD', amountIn: '1' }).expect(404);
    expect(q.body.error.code).toBe('NOT_FOUND');
  });

  it('saves and validates profile preferences', async () => {
    const s = await signup();
    const ok = await http().patch('/me').set(auth(s)).send({ theme: 'light', accent: 'violet', hiddenAssets: ['TRX'], displayCurrency: 'ARS' }).expect(200);
    expect(ok.body).toMatchObject({ theme: 'light', accent: 'violet', hiddenAssets: ['TRX'], displayCurrency: 'ARS' });
    await http().patch('/me').set(auth(s)).send({ kycTier: 3 }).expect(400); // users can't promote themselves
    await http().patch('/me').set(auth(s)).send({ theme: 'neon' }).expect(400);
  });
});

describe('conversions', () => {
  it('executes a locked quote, books spread revenue, and never exposes it', async () => {
    const s = await signup();
    const revenueBefore = await ledger.balanceOf(acc.revenueSpread('USD'));
    const q = await http().post('/quotes').set(auth(s)).send({ accountId: s.main.id, fromAsset: 'USDT', toAsset: 'USD', amountIn: '100' }).expect(200);
    expect(q.body).toMatchObject({ rate: '0.99', amountOut: '99', amountIn: '100' });
    expect(JSON.stringify(q.body)).not.toMatch(/fee|spread|mid/i);

    const c = await http().post('/conversions').set(auth(s)).set('Idempotency-Key', randomUUID()).send({ quoteId: q.body.quoteId }).expect(200);
    expect(await balanceOf(s, s.main.id, 'USDT')).toBe('3100');
    expect(await balanceOf(s, s.main.id, 'USD')).toBe('1349');
    expect((await ledger.balanceOf(acc.revenueSpread('USD'))).minus(revenueBefore).toFixed()).toBe('1');
    const item = await http().get(`/activity/${c.body.activityId}`).set(auth(s)).expect(200);
    expect(item.body).toMatchObject({ type: 'CONVERSION', title: 'Sold USDT', status: 'DONE', amount: '99', asset: 'USD' });
  });

  it('is idempotent per key, single-use per quote, and refuses to overdraw', async () => {
    const s = await signup();
    const q = await http().post('/quotes').set(auth(s)).send({ accountId: s.main.id, fromAsset: 'USD', toAsset: 'SOL', amountIn: '148' }).expect(200);
    const key = randomUUID();
    const first = await http().post('/conversions').set(auth(s)).set('Idempotency-Key', key).send({ quoteId: q.body.quoteId }).expect(200);
    const replay = await http().post('/conversions').set(auth(s)).set('Idempotency-Key', key).send({ quoteId: q.body.quoteId }).expect(200);
    expect(replay.body).toEqual(first.body);
    expect(await balanceOf(s, s.main.id, 'USD')).toBe('1102');
    const reuse = await http().post('/conversions').set(auth(s)).set('Idempotency-Key', randomUUID()).send({ quoteId: q.body.quoteId }).expect(400);
    expect(reuse.body.error.code).toBe('QUOTE_USED');
    await http().post('/conversions').set(auth(s)).send({ quoteId: q.body.quoteId }).expect(400); // key is mandatory

    const big = await http().post('/quotes').set(auth(s)).send({ accountId: s.main.id, fromAsset: 'BNB', toAsset: 'USDT', amountIn: '3.2' }).expect(200);
    const over = await http().post('/conversions').set(auth(s)).set('Idempotency-Key', randomUUID()).send({ quoteId: big.body.quoteId }).expect(400);
    expect(over.body.error.code).toBe('INSUFFICIENT_FUNDS');
    expect(await balanceOf(s, s.main.id, 'BNB')).toBe('3.1');
  });

  it('rejects expired quotes', async () => {
    const s = await signup();
    const q = await http().post('/quotes').set(auth(s)).send({ accountId: s.main.id, fromAsset: 'USD', toAsset: 'EUR', amountIn: '10' }).expect(200);
    await prisma.quote.update({ where: { id: q.body.quoteId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await http().post('/conversions').set(auth(s)).set('Idempotency-Key', randomUUID()).send({ quoteId: q.body.quoteId }).expect(400);
    expect(res.body.error.code).toBe('QUOTE_EXPIRED');
  });

  it('cannot double-spend under concurrency', async () => {
    const s = await signup();
    // Ten parallel conversions of 1,000 USDT against a 3,200 balance: exactly three can win.
    const quotes = await Promise.all(Array.from({ length: 10 }, () =>
      http().post('/quotes').set(auth(s)).send({ accountId: s.main.id, fromAsset: 'USDT', toAsset: 'USD', amountIn: '1000' })));
    const results = await Promise.all(quotes.map((q) =>
      http().post('/conversions').set(auth(s)).set('Idempotency-Key', randomUUID()).send({ quoteId: q.body.quoteId })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(3);
    expect(results.filter((r) => r.body?.error?.code === 'INSUFFICIENT_FUNDS')).toHaveLength(7);
    expect(await balanceOf(s, s.main.id, 'USDT')).toBe('200');
    expect(await balanceOf(s, s.main.id, 'USD')).toBe('4220');
  });
});

describe('on-chain send', () => {
  it('reserves funds, leaves from the previewed one-time address, then confirms', async () => {
    const s = await signup();
    const body = { accountId: s.main.id, asset: 'USDT', chain: 'tron', toAddress: TRON, amount: '250.5' };
    const preview = await http().post('/withdrawals/preview').set(auth(s)).send(body).expect(200);
    expect(validateAddress('tron', preview.body.fromAddress)).toBe(true);

    const w = await http().post('/withdrawals').set(auth(s)).set('Idempotency-Key', randomUUID()).send(body).expect(201);
    expect(w.body.fromAddress).toBe(preview.body.fromAddress);
    expect(await balanceOf(s, s.main.id, 'USDT')).toBe('2949.5');

    await waitFor(async () => (await http().get(`/withdrawals/${w.body.id}`).set(auth(s))).body.status === 'CONFIRMED');
    const item = await http().get(`/activity/${w.body.activityId}`).set(auth(s)).expect(200);
    expect(item.body).toMatchObject({ status: 'DONE', detail: { fromIsOneTime: true, toAddress: TRON, explorerName: 'Tronscan' } });
    const used = await prisma.outboundAddress.findUniqueOrThrow({ where: { address: w.body.fromAddress } });
    expect(used.status).toBe('SPENT');

    const next = await http().post('/withdrawals/preview').set(auth(s)).send(body).expect(200);
    expect(next.body.fromAddress).not.toBe(preview.body.fromAddress); // never reused
  });

  it('validates address, chain and balance, and a replayed key sends once', async () => {
    const s = await signup();
    const base = { accountId: s.main.id, asset: 'USDT', amount: '1' };
    const post = (b: object, key = randomUUID()) => http().post('/withdrawals').set(auth(s)).set('Idempotency-Key', key).send(b);
    expect((await post({ ...base, chain: 'sol', toAddress: TRON })).body.error.code).toBe('INVALID_ADDRESS');
    // Savings holds no TRX at all.
    expect((await post({ accountId: s.savings.id, asset: 'TRX', chain: 'tron', toAddress: TRON, amount: '5' })).body.error.code).toBe('INSUFFICIENT_FUNDS');
    expect((await post({ ...base, asset: 'TRX', chain: 'bnb', toAddress: '0x55d398326f99059fF775485246999027B3197955' })).body.error.code).toBe('UNSUPPORTED_CHAIN');

    const key = randomUUID();
    const a = await post({ ...base, chain: 'tron', toAddress: TRON, amount: '10' }, key);
    const b = await post({ ...base, chain: 'tron', toAddress: TRON, amount: '10' }, key);
    expect(b.body).toEqual(a.body);
    expect(await balanceOf(s, s.main.id, 'USDT')).toBe('3190');
  });

  it('refunds a failed withdrawal back to the user', async () => {
    const s = await signup();
    const { WithdrawalsService } = await import('../src/withdrawals/withdrawals.service');
    const w = await http().post('/withdrawals').set(auth(s)).set('Idempotency-Key', randomUUID())
      .send({ accountId: s.main.id, asset: 'SOL', chain: 'sol', toAddress: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', amount: '4.8' }).expect(201);
    expect(await balanceOf(s, s.main.id, 'SOL')).toBe('20');
    await app.get(WithdrawalsService).refund(w.body.id);
    await app.get(WithdrawalsService).refund(w.body.id); // retry is a no-op
    expect(await balanceOf(s, s.main.id, 'SOL')).toBe('24.8');
    const item = await http().get(`/activity/${w.body.activityId}`).set(auth(s)).expect(200);
    expect(item.body.status).toBe('FAILED');
  });

  it('gives each account a stable, valid deposit address per chain', async () => {
    const s = await signup();
    const get = (id: string, asset: string, chain: string) => http().get(`/accounts/${id}/deposit-address`).query({ asset, chain }).set(auth(s));
    const a = await get(s.main.id, 'USDT', 'sol');
    expect(validateAddress('sol', a.body.address)).toBe(true);
    expect((await get(s.main.id, 'SOL', 'sol')).body.address).toBe(a.body.address);
    expect((await get(s.savings.id, 'USDT', 'sol')).body.address).not.toBe(a.body.address);
    expect((await get(s.main.id, 'TRX', 'sol')).body.error.code).toBe('UNSUPPORTED_CHAIN');
  });
});

describe('cash', () => {
  it('deposits settle through the mock rail', async () => {
    const s = await signup();
    const ins = await http().get('/cash/instructions').query({ accountId: s.main.id, currency: 'EUR', amount: '50' }).set(auth(s)).expect(200);
    expect(ins.body.reference).toMatch(/^HAL-[0-9A-F]{4}-\d{6}$/);
    expect(ins.body.fields.map((f: { label: string }) => f.label)).toContain('IBAN');
    const low = await http().post('/cash/deposits').set(auth(s)).set('Idempotency-Key', randomUUID()).send({ accountId: s.main.id, currency: 'EUR', amount: '5' }).expect(400);
    expect(low.body.error.code).toBe('BELOW_MINIMUM');

    const dep = await http().post('/cash/deposits').set(auth(s)).set('Idempotency-Key', randomUUID()).send({ accountId: s.main.id, currency: 'EUR', amount: '50' }).expect(201);
    expect(dep.body.reference).toBe(ins.body.reference);
    expect(await balanceOf(s, s.main.id, 'EUR')).toBe('340');
    await waitFor(async () => (await balanceOf(s, s.main.id, 'EUR')) === '390');
  });

  it('withdrawals reserve at once, validate the beneficiary, mask it in activity, and can save it', async () => {
    const s = await signup();
    const beneficiary = { rail: 'EU_SEPA', iban: 'NL91ABNA0417164300', holderName: 'Ana Gomez' };
    const post = (b: object) => http().post('/cash/withdrawals').set(auth(s)).set('Idempotency-Key', randomUUID()).send({ accountId: s.main.id, currency: 'EUR', ...b });
    expect((await post({ amount: '10', beneficiary: { ...beneficiary, iban: 'NL00ABNA0417164300' } })).body.error.code).toBe('INVALID_BENEFICIARY');
    expect((await post({ amount: '10', beneficiary: { rail: 'US_ACH', routingNumber: '021000021', accountNumber: '12345678', accountType: 'CHECKING', holderName: 'Ana Gomez' } })).body.error.code).toBe('INVALID_BENEFICIARY');

    const w = await post({ amount: '40', beneficiary, save: true });
    expect(w.status).toBe(201);
    expect(await balanceOf(s, s.main.id, 'EUR')).toBe('300');
    const item = await http().get(`/activity/${w.body.activityId}`).set(auth(s)).expect(200);
    expect(item.body.sub).toBe('SEPA transfer · IBAN ••••4300');
    expect(JSON.stringify(item.body)).not.toContain('NL91ABNA0417164300');
    expect((await http().get('/beneficiaries').query({ currency: 'EUR' }).set(auth(s))).body).toHaveLength(1);
    expect((await post({ amount: '9999', beneficiary })).body.error.code).toBe('INSUFFICIENT_FUNDS');
    await waitFor(async () => (await http().get(`/activity/${w.body.activityId}`).set(auth(s))).body.status === 'DONE');
  });
});

describe('accounts & imports', () => {
  it('creates and renames sub-accounts', async () => {
    const s = await signup();
    const a = await http().post('/accounts').set(auth(s)).send({ name: '' }).expect(201);
    expect(a.body.name).toBe('Account 3');
    expect((await http().patch(`/accounts/${a.body.id}`).set(auth(s)).send({ name: '  Travel  ' })).body.name).toBe('Travel');
    await http().patch(`/accounts/${a.body.id}`).set(auth(s)).send({ name: '   ' }).expect(400);
  });

  it('previews then sweeps an import without ever persisting the secret', async () => {
    const s = await signup();
    const secret = 'abandon '.repeat(11) + 'about';
    await http().post('/imports/preview').set(auth(s)).send({ kind: 'MNEMONIC', secret: 'too few words', name: '' }).expect(400);
    const p = await http().post('/imports/preview').set(auth(s)).send({ kind: 'MNEMONIC', secret, name: 'Old wallet' }).expect(200);
    const done = await http().post(`/imports/${p.body.importId}/confirm`).set(auth(s)).expect(200);
    for (const f of p.body.found) expect(await balanceOf(s, done.body.accountId, f.asset)).toBe(f.amount);
    const row = await prisma.import.findUniqueOrThrow({ where: { id: p.body.importId } });
    expect(JSON.stringify(row)).not.toContain('abandon');
    await http().post(`/imports/${p.body.importId}/confirm`).set(auth(s)).expect(404); // single use
  });
});

describe('ledger', () => {
  it('rejects unbalanced journals and stays reconciled after everything above', async () => {
    await expect(ledger.post({
      type: 'ADJUSTMENT', actor: 'test',
      postings: [{ account: acc.user('x', 'USDT'), amount: '5' }, { account: acc.user('x', 'USD'), amount: '-5' }],
    })).rejects.toMatchObject({ code: 'LEDGER_UNBALANCED' });
    expect(await ledger.reconcile()).toEqual([]);
  });

  it('nets to zero for every asset across the whole book', async () => {
    const rows = await prisma.balance.findMany({ include: { ledgerAccount: { select: { asset: true } } } });
    const perAsset = new Map<string, ReturnType<typeof D>>();
    for (const r of rows) perAsset.set(r.ledgerAccount.asset, (perAsset.get(r.ledgerAccount.asset) ?? D(0)).plus(r.amount.toString()));
    expect(perAsset.size).toBeGreaterThan(0);
    for (const [asset, sum] of perAsset) expect(`${asset}:${sum.toFixed()}`).toBe(`${asset}:0`);
  });
});
