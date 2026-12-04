import { beforeEach, describe, expect, it } from 'vitest';
import { D, totpCode, validateAddress } from '@halley/shared';
import { ApiError } from '../src/api/api';
import { memoryStore } from '../src/api/mock/db';
import { createMockApi } from '../src/api/mock/server';

let clock = 1_800_000_000_000;
const advance = (ms: number) => (clock += ms);
let store = memoryStore();
let api = createMockApi({ store, now: () => clock });

const expectApiError = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toBeInstanceOf(ApiError);
  await p.catch((e: ApiError) => expect(e.code).toBe(code));
};

async function signup(handle = 'ana.gomez') {
  const { recoveryCode } = await api.auth.signupPassword({ userHandle: handle, password: 'correct horse' });
  const accounts = await api.accounts.list();
  return { recoveryCode, main: accounts[0], savings: accounts[1] };
}
const balanceOf = async (accountId: string, asset: string) =>
  (await api.accounts.balances(accountId)).find((b) => b.asset === asset)!.amount;

beforeEach(() => {
  clock = 1_800_000_000_000;
  store = memoryStore();
  api = createMockApi({ store, now: () => clock });
});

describe('auth', () => {
  it('signs up with demo balances, a recovery code, and a session', async () => {
    const { recoveryCode, main, savings } = await signup();
    expect(recoveryCode).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    expect(main.name).toBe('Main');
    expect(savings.name).toBe('Savings');
    expect(await balanceOf(main.id, 'USDT')).toBe('3200');
    expect(await balanceOf(main.id, 'ARS')).toBe('185000');
    expect((await api.accounts.activity(main.id)).length).toBe(5);
    expect(await api.auth.restore()).toBe(true);
  });

  it('never stores the password or recovery code in the clear', async () => {
    const { recoveryCode } = await signup();
    const raw = store.getItem('halley.mock.v1')!;
    expect(raw).not.toContain('correct horse');
    expect(raw).not.toContain(recoveryCode);
    expect(raw).not.toContain(recoveryCode.replace(/-/g, ''));
  });

  it('rejects weak input and duplicate handles', async () => {
    await expectApiError(api.auth.signupPassword({ userHandle: 'ana', password: 'correct horse' }), 'INVALID_HANDLE');
    await expectApiError(api.auth.signupPassword({ userHandle: 'ana.gomez', password: 'short' }), 'WEAK_PASSWORD');
    await signup();
    await expectApiError(api.auth.signupPassword({ userHandle: 'ANA.GOMEZ', password: 'correct horse' }), 'HANDLE_TAKEN');
  });

  it('logs out and back in; wrong credentials give one generic error', async () => {
    await signup();
    await api.auth.logout();
    await expectApiError(api.me.get(), 'UNAUTHENTICATED');
    await expectApiError(api.auth.loginPassword({ userHandle: 'ana.gomez', password: 'nope' }), 'INVALID_CREDENTIALS');
    await expectApiError(api.auth.loginPassword({ userHandle: 'nobody.here', password: 'correct horse' }), 'INVALID_CREDENTIALS');
    expect(await api.auth.loginPassword({ userHandle: 'Ana.Gomez', password: 'correct horse' })).toEqual({ twofaRequired: false });
    expect((await api.me.get()).userHandle).toBe('ana.gomez');
  });

  it('recovers with the code exactly once and rotates it', async () => {
    const { recoveryCode } = await signup();
    await api.auth.logout();
    await expectApiError(api.auth.recover({ recoveryCode: 'AAAA-BBBB-CCCC-DDDD' }), 'INVALID_RECOVERY');
    const { resetToken } = await api.auth.recover({ recoveryCode: recoveryCode.toLowerCase() });
    const next = await api.auth.recoverPassword({ resetToken, password: 'brand new pass' });
    expect(next.recoveryCode).not.toBe(recoveryCode);
    await api.auth.logout();
    await expectApiError(api.auth.recover({ recoveryCode }), 'INVALID_RECOVERY');
    expect(await api.auth.loginPassword({ userHandle: 'ana.gomez', password: 'brand new pass' })).toEqual({ twofaRequired: false });
  });

  it('enforces TOTP two-factor at login', async () => {
    await signup();
    const { secret } = await api.security.totpSetup();
    await expectApiError(api.security.totpEnable({ code: '000000' }), 'INVALID_CODE');
    await api.security.totpEnable({ code: totpCode(secret, clock) });
    expect((await api.security.get()).twofaMethod).toBe('TOTP');
    await api.auth.logout();

    const res = await api.auth.loginPassword({ userHandle: 'ana.gomez', password: 'correct horse' });
    if (!res.twofaRequired) throw new Error('expected a 2FA challenge');
    await expectApiError(api.me.get(), 'UNAUTHENTICATED');
    await expectApiError(api.auth.twofaVerify({ challengeId: res.challengeId, code: '123456' }), 'INVALID_CODE');
    await api.auth.twofaVerify({ challengeId: res.challengeId, code: totpCode(secret, clock) });
    expect((await api.me.get()).userHandle).toBe('ana.gomez');
  });

  it('locks a 2FA challenge after 5 bad codes', async () => {
    await signup();
    const { secret } = await api.security.totpSetup();
    await api.security.totpEnable({ code: totpCode(secret, clock) });
    await api.auth.logout();
    const res = await api.auth.loginPassword({ userHandle: 'ana.gomez', password: 'correct horse' });
    if (!res.twofaRequired) throw new Error('expected a 2FA challenge');
    for (let i = 0; i < 5; i++) await api.auth.twofaVerify({ challengeId: res.challengeId, code: '111111' }).catch(() => {});
    await expectApiError(api.auth.twofaVerify({ challengeId: res.challengeId, code: totpCode(secret, clock) }), 'TOO_MANY_ATTEMPTS');
  });

  it('signs up and logs in through Telegram', async () => {
    const { linkCode } = await api.auth.signupTelegramStart();
    await expectApiError(api.auth.signupTelegramVerify({ linkCode, code: '12' }), 'INVALID_CODE');
    const { telegramUsername } = await api.auth.signupTelegramVerify({ linkCode, code: '123456' });
    expect((await api.me.get()).authMethod).toBe('TELEGRAM');
    await api.auth.logout();
    const { challengeId } = await api.auth.loginTelegramSend({ telegramUsername: '@' + telegramUsername });
    await api.auth.loginTelegramVerify({ challengeId, code: '654321' });
    expect((await api.me.get()).telegramUsername).toBe(telegramUsername);
    // Unknown usernames get a challenge too, but it can never be redeemed.
    await api.auth.logout();
    const ghost = await api.auth.loginTelegramSend({ telegramUsername: 'ghost' });
    await expectApiError(api.auth.loginTelegramVerify({ challengeId: ghost.challengeId, code: '654321' }), 'INVALID_CODE');
  });

  it('signs up and logs in through Telegram PumaPay-style (deep-link confirm)', async () => {
    const start = await api.auth.signupTelegramStart();
    const pending = await api.auth.telegramStatus(start.linkCode);
    expect(pending.status).toBe('ready');
    if (pending.status !== 'ready') throw new Error('expected ready');
    const { telegramUsername, recoveryCode } = await api.auth.signupTelegramComplete({
      linkCode: start.linkCode, confirmToken: pending.confirmToken,
    });
    expect(recoveryCode.length).toBeGreaterThan(10);
    expect((await api.me.get()).authMethod).toBe('TELEGRAM');
    expect((await api.me.get()).telegramUsername).toBe(telegramUsername);
    await api.auth.logout();

    const login = await api.auth.loginTelegramStart();
    const ready = await api.auth.telegramStatus(login.linkCode);
    expect(ready.status).toBe('ready');
    if (ready.status !== 'ready') throw new Error('expected ready');
    const res = await api.auth.loginTelegramComplete({ linkCode: login.linkCode, confirmToken: ready.confirmToken });
    expect(res.twofaRequired).toBe(false);
    expect((await api.me.get()).telegramUsername).toBe(telegramUsername);
  });

  it('signs up and logs in with a mock passkey', async () => {
    const options = await api.auth.passkeyRegisterOptions({ userHandle: 'pass.key1' });
    expect(options.challenge).toBeTruthy();
    const { recoveryCode } = await api.auth.passkeyRegisterVerify({
      userHandle: 'pass.key1',
      response: { id: 'cred-1', mock: true, response: { clientDataJSON: 'x' } },
      deviceLabel: 'Test key',
    });
    expect(recoveryCode.length).toBeGreaterThan(10);
    expect((await api.me.get()).authMethod).toBe('PASSKEY');
    expect((await api.security.get()).passkeys).toHaveLength(1);
    await api.auth.logout();

    const loginOpts = await api.auth.passkeyLoginOptions({ userHandle: 'pass.key1' });
    const res = await api.auth.passkeyLoginVerify({
      response: { id: 'cred-1', mock: true, response: { clientDataJSON: 'x' } },
    });
    expect(res.twofaRequired).toBe(false);
    expect((await api.me.get()).userHandle).toBe('pass.key1');
    expect(loginOpts.challenge).toBeTruthy();
  });

  it('keeps accounts private to their owner', async () => {
    const a = await signup('first.user');
    await api.auth.logout();
    await signup('second.user');
    await expectApiError(api.accounts.balances(a.main.id), 'NOT_FOUND');
    await expectApiError(api.accounts.rename(a.main.id, 'mine now'), 'NOT_FOUND');
  });
});

describe('conversions', () => {
  it('executes against a locked quote and books the spread as revenue', async () => {
    const { main } = await signup();
    const q = await api.quotes.create({ accountId: main.id, fromAsset: 'USDT', toAsset: 'USD', amountIn: '100' });
    expect(q.rate).toBe('0.99');
    expect(q.amountOut).toBe('99');
    expect(JSON.stringify(q)).not.toMatch(/fee|spread/i); // §3.4
    await api.conversions.create({ quoteId: q.quoteId }, 'k1');
    expect(await balanceOf(main.id, 'USDT')).toBe('3100');
    expect(await balanceOf(main.id, 'USD')).toBe('1349');
    const [latest] = await api.accounts.activity(main.id);
    expect(latest).toMatchObject({ type: 'CONVERSION', title: 'Sold USDT', status: 'DONE', amount: '99', asset: 'USD' });
  });

  it('is idempotent, single-use, and expires after 30 s', async () => {
    const { main } = await signup();
    const q = await api.quotes.create({ accountId: main.id, fromAsset: 'USD', toAsset: 'SOL', amountIn: '148' });
    const first = await api.conversions.create({ quoteId: q.quoteId }, 'same-key');
    const again = await api.conversions.create({ quoteId: q.quoteId }, 'same-key');
    expect(again).toEqual(first);
    expect(await balanceOf(main.id, 'USD')).toBe('1102');
    await expectApiError(api.conversions.create({ quoteId: q.quoteId }, 'other-key'), 'QUOTE_USED');

    const stale = await api.quotes.create({ accountId: main.id, fromAsset: 'USD', toAsset: 'SOL', amountIn: '10' });
    advance(30_001);
    await expectApiError(api.conversions.create({ quoteId: stale.quoteId }, 'k3'), 'QUOTE_EXPIRED');
  });

  it('refuses to overdraw', async () => {
    const { main } = await signup();
    const q = await api.quotes.create({ accountId: main.id, fromAsset: 'BNB', toAsset: 'USDT', amountIn: '3.2' });
    await expectApiError(api.conversions.create({ quoteId: q.quoteId }, 'k'), 'INSUFFICIENT_FUNDS');
    expect(await balanceOf(main.id, 'BNB')).toBe('3.1');
  });
});

describe('on-chain send', () => {
  const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

  it('reserves funds, sends from the previewed one-time address, then confirms', async () => {
    const { main } = await signup();
    const req = { accountId: main.id, asset: 'USDT' as const, chain: 'tron' as const, toAddress: TRON, amount: '250.5' };
    const preview = await api.withdrawals.preview(req);
    expect(validateAddress('tron', preview.fromAddress)).toBe(true);
    const w = await api.withdrawals.create(req, 'w1');
    expect(w.fromAddress).toBe(preview.fromAddress);
    expect(await balanceOf(main.id, 'USDT')).toBe('2949.5');
    expect((await api.activity.get(w.activityId)).status).toBe('PENDING');

    advance(9_000);
    const done = await api.activity.get(w.activityId);
    expect(done.status).toBe('DONE');
    expect(done.detail).toMatchObject({ fromIsOneTime: true, toAddress: TRON, explorerName: 'Tronscan' });
    expect(done.detail.explorerUrl).toContain(done.detail.txid);

    // The next transfer leaves from a different address.
    expect((await api.withdrawals.preview(req)).fromAddress).not.toBe(preview.fromAddress);
  });

  it('validates the address for the chosen chain and the balance', async () => {
    const { main } = await signup();
    const base = { accountId: main.id, asset: 'USDT' as const, amount: '1' };
    await expectApiError(api.withdrawals.create({ ...base, chain: 'sol', toAddress: TRON }, 'a'), 'INVALID_ADDRESS');
    await expectApiError(api.withdrawals.create({ ...base, chain: 'tron', toAddress: TRON, amount: '99999' }, 'b'), 'INSUFFICIENT_FUNDS');
    await expectApiError(
      api.withdrawals.create({ accountId: main.id, asset: 'TRX', chain: 'bnb', toAddress: '0x55d398326f99059fF775485246999027B3197955', amount: '1' }, 'c'),
      'UNSUPPORTED_CHAIN',
    );
  });

  it('gives each account a stable, valid deposit address per chain', async () => {
    const { main, savings } = await signup();
    const a = await api.accounts.depositAddress(main.id, 'USDT', 'sol');
    expect(validateAddress('sol', a.address)).toBe(true);
    expect((await api.accounts.depositAddress(main.id, 'SOL', 'sol')).address).toBe(a.address);
    expect((await api.accounts.depositAddress(savings.id, 'USDT', 'sol')).address).not.toBe(a.address);
    expect(validateAddress('bnb', (await api.accounts.depositAddress(main.id, 'BNB', 'bnb')).address)).toBe(true);
    await expectApiError(api.accounts.depositAddress(main.id, 'TRX', 'sol'), 'UNSUPPORTED_CHAIN');
  });

  it('credits simulated deposits', async () => {
    const { main } = await signup();
    await api.dev.simulateDeposit(main.id, 'TRX', 'tron', '100');
    expect(await balanceOf(main.id, 'TRX')).toBe('12580.5');
  });
});

describe('cash', () => {
  it('deposits settle after the mock rail delay', async () => {
    const { main } = await signup();
    const ins = await api.cash.instructions({ accountId: main.id, currency: 'EUR', amount: '50' });
    expect(ins.reference).toMatch(/^HAL-[0-9A-F]{4}-\d{6}$/);
    expect(ins.fields.map((f) => f.label)).toContain('IBAN');
    await expectApiError(api.cash.deposit({ accountId: main.id, currency: 'EUR', amount: '5' }, 'd0'), 'BELOW_MINIMUM');
    const dep = await api.cash.deposit({ accountId: main.id, currency: 'EUR', amount: '50' }, 'd1');
    expect(dep.reference).toBe(ins.reference);
    expect(await balanceOf(main.id, 'EUR')).toBe('340');
    advance(31_000);
    expect(await balanceOf(main.id, 'EUR')).toBe('390');
    expect((await api.activity.get(dep.activityId)).status).toBe('DONE');
  });

  it('withdrawals reserve immediately, validate the beneficiary, and can save it', async () => {
    const { main } = await signup();
    const beneficiary = { rail: 'EU_SEPA' as const, iban: 'NL91ABNA0417164300', holderName: 'Ana Gomez' };
    await expectApiError(
      api.cash.withdraw({ accountId: main.id, currency: 'EUR', amount: '10', beneficiary: { ...beneficiary, iban: 'NL00ABNA0417164300' }, save: false }, 'x'),
      'INVALID_BENEFICIARY',
    );
    const w = await api.cash.withdraw({ accountId: main.id, currency: 'EUR', amount: '40', beneficiary, save: true }, 'w');
    expect(await balanceOf(main.id, 'EUR')).toBe('300');
    const item = await api.activity.get(w.activityId);
    expect(item.sub).toBe('SEPA transfer · IBAN ••••4300');
    expect(JSON.stringify(item)).not.toContain('NL91ABNA0417164300');
    expect(await api.cash.beneficiaries('EUR')).toHaveLength(1);
    await expectApiError(api.cash.withdraw({ accountId: main.id, currency: 'EUR', amount: '9999', beneficiary, save: false }, 'y'), 'INSUFFICIENT_FUNDS');
  });
});

describe('accounts & imports', () => {
  it('creates and renames sub-accounts', async () => {
    await signup();
    const a = await api.accounts.create({ name: '' });
    expect(a.name).toBe('Account 3');
    expect((await api.accounts.rename(a.id, '  Travel  ')).name).toBe('Travel');
    await expectApiError(api.accounts.rename(a.id, '   '), 'INVALID_NAME');
  });

  it('previews then sweeps an import without persisting the secret', async () => {
    await signup();
    const secret = 'abandon '.repeat(11) + 'about';
    await expectApiError(api.imports.preview({ kind: 'MNEMONIC', secret: 'too few words', name: '' }), 'INVALID_SECRET');
    const p = await api.imports.preview({ kind: 'MNEMONIC', secret, name: 'Old wallet' });
    const { accountId } = await api.imports.confirm(p.importId);
    for (const f of p.found) expect(await balanceOf(accountId, f.asset)).toBe(f.amount);
    expect(store.getItem('halley.mock.v1')).not.toContain('abandon');
    await expectApiError(api.imports.confirm(p.importId), 'NOT_FOUND');
  });
});

describe('ledger invariants', () => {
  it('survives a reload and keeps user liabilities backed', async () => {
    const { main } = await signup();
    const q = await api.quotes.create({ accountId: main.id, fromAsset: 'SOL', toAsset: 'ARS', amountIn: '1.5' });
    await api.conversions.create({ quoteId: q.quoteId }, 'c');
    const before = await api.accounts.balances(main.id);

    const reloaded = createMockApi({ store, now: () => clock });
    expect(await reloaded.accounts.balances(main.id)).toEqual(before);
    expect(D(before.find((b) => b.asset === 'SOL')!.amount).toFixed()).toBe('23.3');
  });

  it('applies profile preferences', async () => {
    await signup();
    const me = await api.me.patch({ theme: 'light', accent: 'violet', hiddenAssets: ['TRX'], displayCurrency: 'ARS' });
    expect(me).toMatchObject({ theme: 'light', accent: 'violet', hiddenAssets: ['TRX'], displayCurrency: 'ARS' });
  });
});
