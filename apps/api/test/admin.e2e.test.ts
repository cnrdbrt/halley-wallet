import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import type { AdminRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { totpCode, type AccountSummary, type BalanceRow } from '@halley/shared';
import { AdminAuthService } from '../src/admin/admin-auth.service';
import { createApp } from '../src/bootstrap';
import { PrismaService } from '../src/infra/prisma.service';
import { RedisService } from '../src/infra/redis.service';

let app: INestApplication;
let prisma: PrismaService;
let redis: RedisService;
const http = () => request(app.getHttpServer());
const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const ADMIN_PASSWORD = 'operator-passphrase-1';

interface Operator { id: string; email: string; token: string; secret: string }
async function operator(role: AdminRole): Promise<Operator> {
  const email = `${role.toLowerCase()}-${randomUUID().slice(0, 8)}@halley.test`;
  const created = await app.get(AdminAuthService).createAdmin({ email, role, password: ADMIN_PASSWORD });
  const login = await http().post('/admin/auth/login').send({ email, password: ADMIN_PASSWORD, code: totpCode(created.totpSecret) }).expect(200);
  return { id: created.id, email, token: login.body.token, secret: created.totpSecret };
}
const as = (o: { token: string }) => ({ Authorization: `Bearer ${o.token}` });

async function user() {
  const handle = 'u' + randomUUID().replace(/-/g, '').slice(0, 12);
  const res = await http().post('/auth/signup/password').send({ userHandle: handle, password: 'correct horse battery' }).expect(201);
  const auth = { Authorization: `Bearer ${res.body.access}` };
  const accounts = (await http().get('/accounts').set(auth)).body as AccountSummary[];
  const me = (await http().get('/me').set(auth)).body as { id: string };
  return { handle, auth, id: me.id, main: accounts[0] };
}
const balance = async (u: { auth: object }, accountId: string, asset: string) =>
  ((await http().get(`/accounts/${accountId}/balances`).set(u.auth)).body as BalanceRow[]).find((b) => b.asset === asset)!.amount;
const waitFor = async (check: () => Promise<boolean>, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await check()) return;
  throw new Error('timed out');
};

beforeAll(async () => {
  app = await createApp();
  await app.init();
  prisma = app.get(PrismaService);
  redis = app.get(RedisService);
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  const keys = await redis.client.keys('rl:*');
  if (keys.length) await redis.client.del(...keys);
});

describe('admin auth', () => {
  it('needs password AND a TOTP code, answers every failure the same way, and audits logins', async () => {
    const email = `owner-${randomUUID().slice(0, 8)}@halley.test`;
    const { totpSecret } = await app.get(AdminAuthService).createAdmin({ email, role: 'OWNER', password: ADMIN_PASSWORD });
    const tries = [
      { email, password: ADMIN_PASSWORD },
      { email, password: ADMIN_PASSWORD, code: '000000' },
      { email, password: 'wrong-password-123', code: totpCode(totpSecret) },
      { email: 'nobody@halley.test', password: ADMIN_PASSWORD, code: totpCode(totpSecret) },
      { email, password: '', code: '' },
    ];
    const bodies = [];
    for (const t of tries) bodies.push((await http().post('/admin/auth/login').send(t).expect(401)).body);
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
    await http().post('/admin/auth/login').send({ email, password: ADMIN_PASSWORD, code: totpCode(totpSecret) }).expect(429); // 5 per minute per IP
    await redis.client.del(...(await redis.client.keys('rl:*')));

    const ok = await http().post('/admin/auth/login').send({ email, password: ADMIN_PASSWORD, code: totpCode(totpSecret) }).expect(200);
    expect((await http().get('/admin/auth/me').set(as(ok.body))).body).toMatchObject({ email, role: 'OWNER' });
    const stored = await prisma.adminSession.findFirstOrThrow({ where: { adminId: ok.body.admin.id } });
    expect(stored.tokenHash).not.toBe(ok.body.token); // only a hash is kept
    expect(await prisma.auditLog.count({ where: { target: email, action: 'LOGIN_FAILED' } })).toBeGreaterThanOrEqual(3);

    await http().post('/admin/auth/logout').set(as(ok.body)).expect(204);
    await http().get('/admin/metrics').set(as(ok.body)).expect(401);
    await http().post('/admin/auth/login').send({ email, password: 'short', code: '1' }).expect(401);
  });

  it('keeps user tokens and admin tokens in separate worlds', async () => {
    const u = await user();
    const owner = await operator('OWNER');
    await http().get('/admin/metrics').set(u.auth).expect(401);
    await http().get('/me').set(as(owner)).expect(401);
    await http().get('/admin/metrics').expect(401);
  });

  it('enforces roles: READONLY reads everything and changes nothing', async () => {
    const ro = await operator('READONLY');
    const u = await user();
    for (const path of ['/admin/metrics', '/admin/custody', '/admin/users', `/admin/users/${u.id}`, '/admin/tx/withdrawals', '/admin/pricing', '/admin/rails', '/admin/risk/flags', '/admin/settings', '/admin/admins', '/admin/approvals', '/admin/audit']) {
      await http().get(path).set(as(ro)).expect(200);
    }
    await http().post(`/admin/users/${u.id}/status`).set(as(ro)).send({ status: 'FROZEN', reason: 'testing roles' }).expect(403);
    await http().put('/admin/settings/withdrawals_paused').set(as(ro)).send({ value: true }).expect(403);
    await http().put('/admin/pricing/rules').set(as(ro)).send({ pair: '*', operation: 'CONVERT', tier: 0, bps: 0 }).expect(403);
    const support = await operator('SUPPORT');
    await http().post('/admin/admins').set(as(support)).send({ email: 'x@halley.test', password: ADMIN_PASSWORD, role: 'OWNER' }).expect(403);
    await http().post('/admin/ledger/adjustments').set(as(support)).send({}).expect(403);
  });
});

describe('admin operations', () => {
  it('never returns password hashes, recovery hashes or TOTP secrets', async () => {
    const owner = await operator('OWNER');
    const u = await user();
    const detail = await http().get(`/admin/users/${u.id}`).set(as(owner)).expect(200);
    expect(detail.body.profile.userHandle).toBe(u.handle);
    expect(detail.body.accounts[0].balances.length).toBeGreaterThan(0);
    const blob = JSON.stringify([detail.body, (await http().get('/admin/users').query({ q: u.handle }).set(as(owner))).body, (await http().get('/admin/admins').set(as(owner))).body]);
    expect(blob).not.toMatch(/argon2|passwordHash|recoveryCodeHash|recoveryLookup|totpSecret/i);
  });

  it('holds large withdrawals for approval, then sends them; rejection refunds', async () => {
    const owner = await operator('OWNER');
    const u = await user();
    const send = (amount: string) => http().post('/withdrawals').set(u.auth).set('Idempotency-Key', randomUUID())
      .send({ accountId: u.main.id, asset: 'USDT', chain: 'tron', toAddress: TRON, amount });

    const small = await send('50').expect(201);
    expect(small.body.status).toBe('APPROVED'); // under AUTO_APPROVE_USD=300
    const big = await send('500').expect(201);
    expect(big.body.status).toBe('REQUESTED');
    expect(await balance(u, u.main.id, 'USDT')).toBe('2650'); // reserved at once, even while waiting

    const queue = await http().get('/admin/tx/withdrawals').query({ status: 'REQUESTED' }).set(as(owner)).expect(200);
    expect(queue.body.find((w: { id: string }) => w.id === big.body.id)).toMatchObject({ amount: '500', user: { userHandle: u.handle } });
    expect((await http().get('/admin/risk/flags').query({ status: 'OPEN' }).set(as(owner))).body.some((f: { refId: string }) => f.refId === big.body.id)).toBe(true);

    await http().post(`/admin/tx/withdrawals/${big.body.id}/approve`).set(as(owner)).expect(200);
    await http().post(`/admin/tx/withdrawals/${big.body.id}/approve`).set(as(owner)).expect(409); // only once
    await waitFor(async () => (await http().get(`/withdrawals/${big.body.id}`).set(u.auth)).body.status === 'CONFIRMED');

    const other = await send('400').expect(201);
    await http().post(`/admin/tx/withdrawals/${other.body.id}/reject`).set(as(owner)).send({ reason: '' }).expect(400);
    await http().post(`/admin/tx/withdrawals/${other.body.id}/reject`).set(as(owner)).send({ reason: 'destination flagged by screening' }).expect(200);
    expect((await http().get(`/withdrawals/${other.body.id}`).set(u.auth)).body.status).toBe('REFUNDED');
    expect(await balance(u, u.main.id, 'USDT')).toBe('2650');
    expect((await http().get(`/activity/${other.body.activityId}`).set(u.auth)).body.status).toBe('FAILED');
  });

  it('freezing a user signs them out and blocks them until unfrozen', async () => {
    const support = await operator('SUPPORT');
    const u = await user();
    await http().post(`/admin/users/${u.id}/status`).set(as(support)).send({ status: 'FROZEN' }).expect(400); // reason is mandatory
    await http().post(`/admin/users/${u.id}/status`).set(as(support)).send({ status: 'FROZEN', reason: 'suspected account takeover' }).expect(200);
    await http().get('/me').set(u.auth).expect(401);
    const login = await http().post('/auth/login/password').send({ userHandle: u.handle, password: 'correct horse battery' });
    expect(login.body.error.code).toBe('ACCOUNT_LOCKED');
    await http().post(`/admin/users/${u.id}/status`).set(as(support)).send({ status: 'ACTIVE', reason: 'identity confirmed by phone' }).expect(200);
    await http().post('/auth/login/password').send({ userHandle: u.handle, password: 'correct horse battery' }).expect(200);
  });

  it('pausing withdrawals from the console stops new sends immediately', async () => {
    const ops = await operator('OPS');
    const u = await user();
    await http().put('/admin/settings/withdrawals_paused').set(as(ops)).send({ value: 'yes' }).expect(400);
    await http().put('/admin/settings/withdrawals_paused').set(as(ops)).send({ value: true }).expect(200);
    await new Promise((r) => setTimeout(r, 50));
    const res = await http().post('/withdrawals').set(u.auth).set('Idempotency-Key', randomUUID()).send({ accountId: u.main.id, asset: 'USDT', chain: 'tron', toAddress: TRON, amount: '5' });
    expect(res.body.error.code).toBe('WITHDRAWALS_PAUSED');
    await http().put('/admin/settings/withdrawals_paused').set(as(ops)).send({ value: false }).expect(200);
    await http().post('/withdrawals').set(u.auth).set('Idempotency-Key', randomUUID()).send({ accountId: u.main.id, asset: 'USDT', chain: 'tron', toAddress: TRON, amount: '5' }).expect(201);
  });

  it('spread rules: pair-specific beats "*", bounds are enforced, the fallback can’t be deleted', async () => {
    const ops = await operator('OPS');
    const u = await user();
    await http().put('/admin/pricing/rules').set(as(ops)).send({ pair: 'USDT/EUR', operation: 'CONVERT', tier: 0, bps: 5000 }).expect(400);
    await http().put('/admin/pricing/rules').set(as(ops)).send({ pair: 'DOGE/USD', operation: 'CONVERT', tier: 0, bps: 10 }).expect(400);
    const rule = await http().put('/admin/pricing/rules').set(as(ops)).send({ pair: 'USDT/USD', operation: 'CONVERT', tier: 0, bps: 25 }).expect(200);
    const q = await http().post('/quotes').set(u.auth).send({ accountId: u.main.id, fromAsset: 'USDT', toAsset: 'USD', amountIn: '100' }).expect(200);
    expect(q.body.rate).toBe('0.9975');
    await http().delete(`/admin/pricing/rules/${rule.body.id}`).set(as(ops)).expect(204);
    const again = await http().post('/quotes').set(u.auth).send({ accountId: u.main.id, fromAsset: 'USDT', toAsset: 'USD', amountIn: '100' }).expect(200);
    expect(again.body.rate).toBe('0.99');
    const fallback = (await http().get('/admin/pricing').set(as(ops))).body.rules.find((r: { pair: string; operation: string; tier: number }) => r.pair === '*' && r.operation === 'CONVERT' && r.tier === 0);
    await http().delete(`/admin/pricing/rules/${fallback.id}`).set(as(ops)).expect(400);
  });

  it('ledger adjustments need a second operator, run exactly once, and stay balanced', async () => {
    const requester = await operator('OPS');
    const approver = await operator('COMPLIANCE');
    const u = await user();
    const body = { accountId: u.main.id, asset: 'USD', amount: '+25.50', note: 'goodwill credit for delayed payout', reason: 'support ticket 4821' };
    await http().post('/admin/ledger/adjustments').set(as(requester)).send({ ...body, reason: '' }).expect(400);
    const req = await http().post('/admin/ledger/adjustments').set(as(requester)).send(body).expect(200);
    expect(req.body.status).toBe('PENDING');
    expect(await balance(u, u.main.id, 'USD')).toBe('1250');

    await http().post(`/admin/approvals/${req.body.id}/approve`).set(as(requester)).expect(409); // not your own
    await http().post(`/admin/approvals/${req.body.id}/approve`).set(as(approver)).expect(200);
    await http().post(`/admin/approvals/${req.body.id}/approve`).set(as(approver)).expect(409); // not twice
    expect(await balance(u, u.main.id, 'USD')).toBe('1275.5');
    const suspense = await prisma.balance.findUniqueOrThrow({ where: { ledgerAccountId: 'SUSPENSE:USD' } });
    expect(Number(suspense.amount)).toBeLessThanOrEqual(-25.5);

    const debit = await http().post('/admin/ledger/adjustments').set(as(requester)).send({ ...body, amount: '-99999', note: 'would overdraw the user' }).expect(200);
    await http().post(`/admin/approvals/${debit.body.id}/approve`).set(as(approver)).expect(400); // ledger refuses; approval stays pending
    expect((await prisma.approval.findUniqueOrThrow({ where: { id: debit.body.id } })).status).toBe('PENDING');
    await http().post(`/admin/approvals/${debit.body.id}/reject`).set(as(approver)).expect(200);
  });

  it('resets a user’s 2FA through an approval and signs them out', async () => {
    const support = await operator('SUPPORT');
    const owner = await operator('OWNER');
    const u = await user();
    const setup = await http().post('/security/totp/setup').set(u.auth).expect(200);
    await http().post('/security/totp/enable').set(u.auth).send({ code: totpCode(setup.body.secret) }).expect(204);
    const req = await http().post(`/admin/users/${u.id}/reset-2fa`).set(as(support)).send({ reason: 'lost phone, verified by video call' }).expect(200);
    await http().post(`/admin/approvals/${req.body.id}/approve`).set(as(support)).expect(403); // SUPPORT can ask, not decide
    await http().post(`/admin/approvals/${req.body.id}/approve`).set(as(owner)).expect(200);
    await http().get('/me').set(u.auth).expect(401);
    const login = await http().post('/auth/login/password').send({ userHandle: u.handle, password: 'correct horse battery' }).expect(200);
    expect(login.body.twofaRequired).toBe(false);
  });

  it('writes every mutation to the audit log with secrets redacted', async () => {
    const owner = await operator('OWNER');
    const email = `new-${randomUUID().slice(0, 8)}@halley.test`;
    const created = await http().post('/admin/admins').set(as(owner)).send({ email, password: ADMIN_PASSWORD, role: 'READONLY' }).expect(201);
    expect(created.body.totpSecret).toMatch(/^[A-Z2-7]+$/);
    await http().post(`/admin/admins/${owner.id}/disabled`).set(as(owner)).send({ disabled: true }).expect(400); // not yourself
    await http().post(`/admin/admins/${created.body.id}/disabled`).set(as(owner)).send({ disabled: true }).expect(200);

    await waitFor(async () => (await prisma.auditLog.count({ where: { adminId: owner.id, action: { contains: '/admin/admins' } } })) >= 3);
    const audit = await http().get('/admin/audit').query({ q: '/admin/admins' }).set(as(owner)).expect(200);
    const mine = audit.body.filter((r: { admin: string }) => r.admin === owner.email);
    expect(JSON.stringify(mine)).toContain('[redacted]');
    expect(JSON.stringify(mine)).not.toContain(ADMIN_PASSWORD);
    expect(mine.some((r: { detail: { outcome: string } }) => r.detail.outcome.startsWith('error'))).toBe(true); // failures are recorded too
  });

  it('reports the dashboard and the public config', async () => {
    const ro = await operator('READONLY');
    const m = await http().get('/admin/metrics').set(as(ro)).expect(200);
    expect(m.body).toMatchObject({ mode: 'mock', features: { cash: true, imports: true }, signer: null });
    expect(m.body.totals.users).toBeGreaterThan(0);
    expect(m.body.assets.find((a: { asset: string }) => a.asset === 'USDT').userBalancesUsd).toBeGreaterThan(0);
    const cfg = await http().get('/config').expect(200);
    expect(cfg.body).toMatchObject({ mode: 'mock', networks: null, assets: { USDT: { chains: ['tron', 'sol', 'bnb'] }, TRX: { chains: ['tron'] } } });
  });
});
