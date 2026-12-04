// In-browser stand-in for apps/api + workers in MODE=mock (HALLEY-SPEC §2, README rule 6).
// It enforces the same domain rules — double-entry ledger, locked quotes, one-time outbound
// addresses, idempotency, hashed recovery codes — so the UX is honest without keys, PSPs or RPC.
import { scryptAsync } from '@noble/hashes/scrypt';
import { bytesToHex, hexToBytes, randomBytes } from '@noble/hashes/utils';
import {
  ALL_ASSETS, CHAINS, CRYPTO_ASSETS, D, Ledger, LedgerError, QUOTE_TTL_MS, RAILS, beneficiaryDetails,
  beneficiaryShort, computeQuote, fmt, fmtAssetAmount, fmtBal, generateRecoveryCode, generateTotpSecret, getAsset,
  getCrypto, getFiat, isCrypto, isFiat, ledgerAccount as acc, neg, normalizeRecoveryCode, otpauthUrl, otpSchema,
  passwordSchema, pos, recoveryCodeWellFormed, shortAddr, toWire, totpVerify, userHandleSchema, validateAddress,
  type AccountSummary, type ActivityItem, type AssetSymbol, type BeneficiaryDetails, type ChainId,
  type CryptoSymbol, type FiatCode, type ImportFound, type Journal, type JournalType, type LoginResult, type Me,
  type HalleyCard, type Posting, type PublicConfig, type Quote, type StreamEvent, type TwofaMethod,
} from '@halley/shared';
import { ApiError, type HalleyApi } from '../api';
import { depositAddressFor, mockAddress, mockTxid, outboundAddressFor } from './addresses';
import { DB_KEY, loadDb, saveDb, type AccountRec, type Db, type KeyValueStore, type PendingOp, type UserRec } from './db';
import { assetStats, change24h, priceMap, priceOf } from './pricing';

export interface MockOptions {
  store: KeyValueStore;
  now?: () => number;
  /** Artificial latency per call, ms. */
  latency?: number;
  /** Settle pending operations on a timer (browser). Tests drive the clock instead. */
  autoTick?: boolean;
}

const SPREAD_BPS = { CONVERT: 100, CASH: 150, SEND: 0 } as const;
const WITHDRAWAL_SETTLE_MS = 8_000;
const FIAT_SETTLE_MS = 30_000; // MockRail auto-settles after 30 s (§10.4)
const SCRYPT = { N: 2 ** 12, r: 8, p: 1, dkLen: 32 };
const DAY = 86_400_000;

const DEPOSIT_INSTRUCTIONS: Record<FiatCode, [string, string][]> = {
  ARS: [['Account holder', 'Halley Custodia S.A.'], ['CUIT', '30-71234567-8'], ['CVU', '0000003100012345678901'], ['Alias', 'HALLEY.CUSTODIA']],
  USD: [['Beneficiary', 'Halley Custody Inc.'], ['Bank', 'Evolve Bank & Trust'], ['Routing (ACH & wire)', '084106768'], ['Account number', '9800123456'], ['Account type', 'Checking'], ['Bank address', '6070 Poplar Ave, Memphis, TN 38119']],
  EUR: [['Beneficiary', 'Halley Custody B.V.'], ['IBAN', 'NL91 ABNA 0417 1643 00'], ['BIC', 'ABNANL2A'], ['Bank', 'ABN AMRO, Amsterdam']],
};

const DEMO_BALANCES: { name: string; kind: 'MAIN' | 'SUB'; bal: Partial<Record<AssetSymbol, string>> }[] = [
  { name: 'Main', kind: 'MAIN', bal: { USDT: '3200', TRX: '12480.5', SOL: '24.8', BNB: '3.1', USD: '1250', EUR: '340', ARS: '185000' } },
  { name: 'Savings', kind: 'SUB', bal: { USDT: '5000', SOL: '6', USD: '400' } },
];

function fnv(str: string) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

async function hashSecret(secret: string, saltHex?: string): Promise<string> {
  const salt = saltHex ? hexToBytes(saltHex) : randomBytes(16);
  const out = await scryptAsync(secret.normalize('NFKC'), salt, SCRYPT);
  return bytesToHex(salt) + ':' + bytesToHex(out);
}
async function verifySecret(secret: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [salt, want] = stored.split(':');
  const got = (await hashSecret(secret, salt)).split(':')[1];
  let diff = got.length ^ want.length;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ (want.charCodeAt(i) || 0);
  return diff === 0;
}

const fail = (code: string, message: string, field?: string, status = 400): never => {
  throw new ApiError(code, message, field, status);
};

export function createMockApi(opts: MockOptions): HalleyApi & {
  dev: {
    reset(): void;
    /** Credit an on-chain deposit as the chain watcher would. */
    simulateDeposit(accountId: string, asset: CryptoSymbol, chain: ChainId, amount: string): Promise<void>;
    tick(): void;
  };
} {
  const now = opts.now ?? Date.now;
  const latency = opts.latency ?? 0;
  let db: Db = loadDb(opts.store);
  let ledger = new Ledger({ journals: db.journals });

  const listeners = new Set<(e: StreamEvent) => void>();
  const emit = (e: StreamEvent) => listeners.forEach((l) => l(e));

  // Short-lived server state that would live in Redis.
  const quotes = new Map<string, Quote & { userId: string; accountId: string; usedAt?: number; spreadRevenue: string }>();
  const challenges = new Map<string, { userId: string; purpose: 'TG_LOGIN' | 'TWOFA'; attempts: number; expiresAt: number }>();
  const linkCodes = new Map<string, {
    purpose: 'SIGNUP' | 'LINK_2FA' | 'LOGIN';
    userId?: string;
    expiresAt: number;
    confirmToken?: string;
    telegramUsername?: string;
    confirmedAt?: number;
  }>();
  const passkeyReg = new Map<string, { userId: string; userHandle: string; challenge: string; expiresAt: number }>();
  const passkeyAuth = new Map<string, { challenge: string; userId: string | null; expiresAt: number }>();
  const resetTokens = new Map<string, { userId: string; expiresAt: number }>();
  const imports = new Map<string, { userId: string; name: string; found: ImportFound[] }>();

  const persist = () => {
    db.journals = ledger.snapshot().journals;
    saveDb(opts.store, db);
  };

  const uid = () => globalThis.crypto.randomUUID();
  const priceAt = (sym: AssetSymbol) => priceOf(sym, now());

  function post(type: JournalType, postings: Posting[], extra: Partial<Journal> = {}) {
    try {
      return ledger.post({ id: uid(), type, actor: 'mock', createdAt: now(), postings, ...extra });
    } catch (e) {
      if (e instanceof LedgerError && e.code === 'INSUFFICIENT_FUNDS') fail('INSUFFICIENT_FUNDS', e.message, 'amount');
      throw e;
    }
  }

  // ---- settlement engine (stands in for chain + rail workers) ----
  function tick() {
    const due = db.pending.filter((p) => p.settleAt <= now());
    if (!due.length) return;
    for (const op of due) settle(op);
    db.pending = db.pending.filter((p) => p.settleAt > now());
    persist();
  }

  function settle(op: PendingOp) {
    const item = db.activity.find((a) => a.id === op.activityId);
    if (op.kind === 'WITHDRAWAL') {
      post('WITHDRAWAL_SETTLE', [
        { account: acc.pendingWithdrawal(op.asset), amount: neg(op.amount) },
        { account: acc.custodyHot(op.chain, op.asset), amount: pos(op.amount) },
      ], { refId: op.id });
      emit({ type: 'withdrawal.status', id: op.id, status: 'CONFIRMED' });
    } else if (op.kind === 'FIAT_IN') {
      post('FIAT_IN', [
        { account: acc.psp(op.asset), amount: neg(op.amount) },
        { account: acc.user(op.accountId, op.asset), amount: pos(op.amount) },
      ], { refId: op.id });
      emit({ type: 'fiat.status', id: op.id, status: 'SETTLED' });
    } else {
      post('FIAT_OUT_SETTLE', [
        { account: acc.pendingWithdrawal(op.asset), amount: neg(op.amount) },
        { account: acc.psp(op.asset), amount: pos(op.amount) },
      ], { refId: op.id });
      emit({ type: 'fiat.status', id: op.id, status: 'SETTLED' });
    }
    if (item) item.status = 'DONE';
    emit({ type: 'balance.updated', accountId: op.accountId });
  }

  if (opts.autoTick) {
    setInterval(tick, 1000);
    setInterval(() => emit({ type: 'price.tick' }), 5000);
  }

  // ---- helpers ----
  async function call<T>(fn: () => Promise<T> | T): Promise<T> {
    if (latency) await new Promise((r) => setTimeout(r, latency));
    tick();
    return fn();
  }

  const currentUser = (): UserRec => {
    const u = db.users.find((x) => x.id === db.sessionUserId);
    return u ?? fail('UNAUTHENTICATED', 'Please log in again', undefined, 401);
  };
  const ownAccount = (id: string): AccountRec => {
    const u = currentUser();
    const a = db.accounts.find((x) => x.id === id && x.userId === u.id);
    return a ?? fail('NOT_FOUND', 'Account not found', undefined, 404);
  };

  const accountTotalUsd = (accountId: string) =>
    ALL_ASSETS.reduce((sum, a) => sum.plus(ledger.userBalance(accountId, a.symbol).mul(priceAt(a.symbol))), D(0));

  const summary = (a: AccountRec): AccountSummary => ({
    id: a.id, name: a.name, kind: a.kind, totalUsd: accountTotalUsd(a.id).toDecimalPlaces(2).toFixed(),
  });

  const toMe = (u: UserRec): Me => ({
    id: u.id, userHandle: u.userHandle, authMethod: u.authMethod, telegramUsername: u.telegramUsername,
    kycTier: u.kycTier, ...u.prefs,
  });

  function addActivity(item: Omit<ActivityItem, 'id' | 'ts'> & { ts?: number }): ActivityItem {
    const full: ActivityItem = { id: uid(), ts: now(), ...item };
    db.activity.unshift(full);
    emit({ type: 'activity.created', accountId: full.accountId, activityId: full.id });
    return full;
  }

  function createAccount(userId: string, name: string, kind: AccountRec['kind']): AccountRec {
    const index = db.accounts.filter((a) => a.userId === userId).length;
    const a: AccountRec = { id: uid(), userId, index, name, kind, createdAt: now() };
    db.accounts.push(a);
    return a;
  }

  /** Appendix B: a new demo user starts with the prototype's accounts, balances and history. */
  function seedDemo(user: UserRec) {
    for (const spec of DEMO_BALANCES) {
      const a = createAccount(user.id, spec.name, spec.kind);
      const postings: Posting[] = [];
      for (const [sym, amount] of Object.entries(spec.bal) as [AssetSymbol, string][]) {
        const contra = isFiat(sym) ? acc.psp(sym) : acc.custodyHot(getCrypto(sym).chains[0], sym);
        postings.push({ account: acc.user(a.id, sym), amount: pos(amount) }, { account: contra, amount: neg(amount) });
      }
      post('SEED', postings, { note: 'Demo balances' });
      if (spec.kind === 'MAIN') seedHistory(a);
    }
  }

  function seedHistory(a: AccountRec) {
    const t = now();
    const base = { accountId: a.id, status: 'DONE' as const };
    const ext = (chain: ChainId, n: number) => mockAddress(chain, `external:${n}`);
    const onchain = (chain: ChainId) => ({
      accountName: a.name, chain, explorerName: CHAINS[chain].explorerName,
    });
    const rows: (Omit<ActivityItem, 'id' | 'ts'> & { ts: number })[] = [
      {
        ...base, ts: t - DAY + 3_000_000, type: 'DEPOSIT', title: 'Received USDT', asset: 'USDT', amount: '2000', direction: 1,
        sub: `Tron · from ${shortAddr(ext('tron', 1))}`,
        detail: { ...onchain('tron'), fromAddress: ext('tron', 1), toAddress: depositAddressFor(a.id, 'tron'), txid: mockTxid('tron', 'h1') },
      },
      {
        ...base, ts: t - 2 * DAY - 9_000_000, type: 'WITHDRAWAL', title: 'Sent USDT', asset: 'USDT', amount: '500', direction: -1,
        sub: `Solana · to ${shortAddr(ext('sol', 2))}`,
        detail: { ...onchain('sol'), toAddress: ext('sol', 2), fromAddress: mockAddress('sol', 'outbound:hist'), fromIsOneTime: true, txid: mockTxid('sol', 'h2') },
      },
      {
        ...base, ts: t - 3 * DAY + 12_000_000, type: 'CONVERSION', title: 'Swapped SOL → USDT', asset: 'USDT', amount: '300', direction: 1,
        sub: 'Instant swap', detail: { accountName: a.name, rate: '1 SOL = 146.52 USDT' },
      },
      {
        ...base, ts: t - 5 * DAY - 4_000_000, type: 'DEPOSIT', title: 'Received BNB', asset: 'BNB', amount: '1.2', direction: 1,
        sub: `BNB Chain · from ${shortAddr(ext('bnb', 3))}`,
        detail: { ...onchain('bnb'), fromAddress: ext('bnb', 3), toAddress: depositAddressFor(a.id, 'bnb'), txid: mockTxid('bnb', 'h3') },
      },
      {
        ...base, ts: t - 7 * DAY - 20_000_000, type: 'FIAT_IN', title: 'Deposit USD', asset: 'USD', amount: '1000', direction: 1,
        sub: 'Bank transfer', detail: { accountName: a.name, method: 'Bank transfer', reference: 'HAL-DEP-88213' },
      },
    ];
    for (const r of rows) {
      const d = r.detail;
      if (d.txid && d.chain) d.explorerUrl = CHAINS[d.chain].explorerTx + d.txid;
      db.activity.push({ id: uid(), ...r });
    }
  }

  async function newUser(
    init: Pick<UserRec, 'authMethod' | 'userHandle' | 'passwordHash' | 'telegramUsername'> & { passkeys?: UserRec['passkeys']; id?: string },
  ) {
    const recoveryCode = generateRecoveryCode();
    const user: UserRec = {
      id: init.id ?? uid(),
      authMethod: init.authMethod,
      userHandle: init.userHandle,
      passwordHash: init.passwordHash,
      telegramUsername: init.telegramUsername,
      recoveryHash: await hashSecret(normalizeRecoveryCode(recoveryCode)),
      twofaMethod: null, totpSecret: null, pendingTotpSecret: null, passkeys: init.passkeys ?? [], kycTier: 0,
      prefs: { displayCurrency: 'USD', theme: 'light', accent: 'blue', hideBalances: false, hiddenAssets: [], assetSort: 'value' },
      createdAt: now(),
    };
    db.users.push(user);
    seedDemo(user);
    db.sessionUserId = user.id;
    persist();
    return { user, recoveryCode };
  }

  function nextDemoTelegramUsername() {
    let n = 1;
    const taken = (name: string) => db.users.some((u) => u.telegramUsername === name);
    while (taken(n === 1 ? 'halley_demo' : `halley_demo${n}`)) n++;
    return n === 1 ? 'halley_demo' : `halley_demo${n}`;
  }

  function challengeFromClientData(clientDataJSON: unknown): string | null {
    if (typeof clientDataJSON !== 'string') return null;
    try {
      const data = JSON.parse(atob(clientDataJSON.replace(/-/g, '+').replace(/_/g, '/'))) as { challenge?: string };
      return data.challenge ?? null;
    } catch {
      return null;
    }
  }

  function idempotent<T>(key: string, run: () => T): T {
    const cutoff = now() - DAY;
    for (const [k, v] of Object.entries(db.idempotency)) if (v.at < cutoff) delete db.idempotency[k];
    const scoped = `${db.sessionUserId}:${key}`;
    const hit = db.idempotency[scoped];
    if (hit) return hit.result as T;
    const result = run();
    db.idempotency[scoped] = { at: now(), result };
    persist();
    return result;
  }

  function newChallenge(userId: string, purpose: 'TG_LOGIN' | 'TWOFA') {
    const challengeId = uid();
    challenges.set(challengeId, { userId, purpose, attempts: 0, expiresAt: now() + 5 * 60_000 });
    return challengeId;
  }

  function takeChallenge(challengeId: string, purpose: 'TG_LOGIN' | 'TWOFA') {
    const c = challenges.get(challengeId);
    if (!c || c.purpose !== purpose || c.expiresAt < now()) return fail('CHALLENGE_EXPIRED', 'That code expired — start again', 'code');
    if (++c.attempts > 5) {
      challenges.delete(challengeId);
      return fail('TOO_MANY_ATTEMPTS', 'Too many attempts — start again', 'code');
    }
    return c;
  }

  /** Telegram codes come from the bot; the mock has no bot, so any 6 digits pass. */
  function checkSecondFactor(user: UserRec, method: TwofaMethod, code: string) {
    if (!otpSchema.safeParse(code).success) fail('INVALID_CODE', 'Enter the 6-digit code', 'code');
    if (method === 'TOTP' && !totpVerify(user.totpSecret ?? '', code, now())) {
      fail('INVALID_CODE', 'That code isn’t right', 'code');
    }
  }

  function afterPrimaryFactor(user: UserRec): LoginResult {
    if (user.twofaMethod) {
      return { twofaRequired: true, challengeId: newChallenge(user.id, 'TWOFA'), twofaMethod: user.twofaMethod };
    }
    db.sessionUserId = user.id;
    persist();
    return { twofaRequired: false };
  }

  const newLinkCode = (purpose: 'SIGNUP' | 'LINK_2FA' | 'LOGIN', userId?: string) => {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const raw = Array.from(randomBytes(7), (b) => A[b & 31]).join('');
    const linkCode = raw.slice(0, 3) + '-' + raw.slice(3);
    linkCodes.set(linkCode, { purpose, userId, expiresAt: now() + 10 * 60_000 });
    return {
      linkCode,
      deepLink: `https://t.me/halleywalletbot?start=${linkCode.replace('-', '')}`,
      botUsername: 'halleywalletbot',
    };
  };

  const takeLinkCode = (linkCode: string, purpose: 'SIGNUP' | 'LINK_2FA', code: string) => {
    const l = linkCodes.get(linkCode);
    if (!l || l.purpose !== purpose || l.expiresAt < now()) return fail('LINK_EXPIRED', 'That link code expired — go back and try again', 'code');
    if (!otpSchema.safeParse(code).success) return fail('INVALID_CODE', 'Enter the 6-digit code from the bot', 'code');
    linkCodes.delete(linkCode);
    return l;
  };

  const takeLinkByConfirm = (linkCode: string, purpose: 'SIGNUP' | 'LINK_2FA' | 'LOGIN', confirmToken: string) => {
    const l = linkCodes.get(linkCode);
    if (!l || l.purpose !== purpose || l.expiresAt < now()) {
      return fail('LINK_EXPIRED', 'That Telegram link expired — go back and try again', 'code');
    }
    if (!l.confirmToken || l.confirmToken !== confirmToken) {
      return fail('LINK_EXPIRED', 'Open the Telegram bot first and tap Start', 'code');
    }
    linkCodes.delete(linkCode);
    return l;
  };

  const telegramStatus = (linkCode: string) => {
    const l = linkCodes.get(linkCode);
    if (!l || l.expiresAt < now()) return { status: 'expired' as const };
    if (l.confirmToken && l.telegramUsername) {
      return { status: 'ready' as const, confirmToken: l.confirmToken, telegramUsername: l.telegramUsername };
    }
    // Mock auto-confirms on first poll so the UI can demo the PumaPay flow without a live bot.
    const confirmToken = uid();
    let telegramUsername: string;
    if (l.purpose === 'LOGIN') {
      telegramUsername = db.users.find((u) => u.telegramUsername)?.telegramUsername ?? nextDemoTelegramUsername();
    } else if (l.purpose === 'LINK_2FA' && l.userId) {
      telegramUsername =
        db.users.find((u) => u.id === l.userId)?.telegramUsername ?? nextDemoTelegramUsername();
    } else {
      telegramUsername = nextDemoTelegramUsername();
    }
    l.confirmToken = confirmToken;
    l.telegramUsername = telegramUsername;
    l.confirmedAt = now();
    return { status: 'ready' as const, confirmToken, telegramUsername };
  };

  const depositReference = (a: AccountRec, currency: FiatCode) =>
    `HAL-${a.id.slice(0, 4).toUpperCase()}-${String(fnv(a.id + currency)).padStart(6, '0').slice(0, 6)}`;

  function parseAmount(amount: string, sym: AssetSymbol) {
    if (!/^\d+(\.\d+)?$/.test(amount)) fail('INVALID_AMOUNT', 'Enter an amount', 'amount');
    const v = toWire(amount, getAsset(sym).decimals);
    if (D(v).lte(0)) fail('INVALID_AMOUNT', 'Enter an amount', 'amount');
    return v;
  }

  // ---- the API ----
  const api: ReturnType<typeof createMockApi> = {
    mode: 'mock',

    config: {
      get: async () => ({
        mode: 'mock' as const, features: { cash: true, imports: true, telegram: true, cards: true, passkeys: true }, telegramBot: 'halleywalletbot', networks: null,
        cards: {
          provider: 'mock' as const, issueVirtualUsd: '2', loadFeeBps: 200, topupMinUsd: 100,
          bins: [
            { bin: '416842', name: 'Visa Business', brand: 'visa' as const, type: 'virtual' as const, bestFor: 'Ad spend' },
            { bin: '557213', name: 'Mastercard World', brand: 'mastercard' as const, type: 'virtual' as const, bestFor: 'Premium' },
            { bin: '489517', name: 'Visa Platinum', brand: 'visa' as const, type: 'virtual' as const, bestFor: 'Apple & Google Pay' },
            { bin: '472305', name: 'Visa Corporate', brand: 'visa' as const, type: 'virtual' as const, bestFor: 'SaaS' },
            { bin: '448585', name: 'Visa Gold', brand: 'visa' as const, type: 'physical' as const, bestFor: 'Physical' },
          ],
        },
        assets: Object.fromEntries(CRYPTO_ASSETS.map((a) => [a.symbol, { chains: a.chains, minDeposit: '0', minWithdrawal: '0' }])) as PublicConfig['assets'],
      }),
    },

    auth: {
      restore: () => call(() => !!db.users.find((u) => u.id === db.sessionUserId)),

      signupPassword: (b) => call(async () => {
        const handle = userHandleSchema.safeParse(b.userHandle);
        if (!handle.success) return fail('INVALID_HANDLE', handle.error.issues[0].message, 'userHandle');
        const pw = passwordSchema.safeParse(b.password);
        if (!pw.success) return fail('WEAK_PASSWORD', pw.error.issues[0].message, 'password');
        if (db.users.some((u) => u.userHandle?.toLowerCase() === handle.data.toLowerCase())) {
          return fail('HANDLE_TAKEN', 'That username is taken', 'userHandle');
        }
        const { recoveryCode } = await newUser({
          authMethod: 'PASSWORD', userHandle: handle.data, passwordHash: await hashSecret(pw.data), telegramUsername: null,
        });
        return { recoveryCode };
      }),

      signupTelegramStart: () => call(() => newLinkCode('SIGNUP')),

      signupTelegramVerify: (b) => call(async () => {
        takeLinkCode(b.linkCode, 'SIGNUP', b.code);
        const telegramUsername = nextDemoTelegramUsername();
        const { recoveryCode } = await newUser({ authMethod: 'TELEGRAM', userHandle: null, passwordHash: null, telegramUsername });
        return { recoveryCode, telegramUsername };
      }),

      telegramStatus: (linkCode) => call(() => telegramStatus(linkCode)),

      signupTelegramComplete: (b) => call(async () => {
        const link = takeLinkByConfirm(b.linkCode, 'SIGNUP', b.confirmToken);
        const telegramUsername = link.telegramUsername ?? nextDemoTelegramUsername();
        if (db.users.some((u) => u.telegramUsername === telegramUsername)) {
          return fail('HANDLE_TAKEN', 'That Telegram is already linked to an account', 'code');
        }
        const { recoveryCode } = await newUser({ authMethod: 'TELEGRAM', userHandle: null, passwordHash: null, telegramUsername });
        return { recoveryCode, telegramUsername };
      }),

      loginPassword: (b) => call(async () => {
        const user = db.users.find((u) => u.userHandle?.toLowerCase() === b.userHandle.trim().toLowerCase());
        // Same error whether the user exists or not.
        const ok = await verifySecret(b.password, user?.passwordHash ?? null);
        if (!user || !ok) return fail('INVALID_CREDENTIALS', 'Wrong username or password', 'password', 401);
        return afterPrimaryFactor(user);
      }),

      loginTelegramSend: (b) => call(() => {
        const name = b.telegramUsername.trim().replace(/^@/, '').toLowerCase();
        const user = db.users.find((u) => u.telegramUsername?.toLowerCase() === name);
        // Always answer with a challenge so usernames can't be enumerated.
        return { challengeId: newChallenge(user?.id ?? 'nobody', 'TG_LOGIN') };
      }),

      loginTelegramVerify: (b) => call(() => {
        const c = takeChallenge(b.challengeId, 'TG_LOGIN');
        if (!otpSchema.safeParse(b.code).success) return fail('INVALID_CODE', 'Enter the 6-digit code', 'code');
        const user = db.users.find((u) => u.id === c.userId);
        if (!user) return fail('INVALID_CODE', 'That code isn’t right', 'code');
        challenges.delete(b.challengeId);
        // Telegram already proved possession of the chat; only a TOTP second factor adds anything.
        if (user.twofaMethod === 'TOTP') return afterPrimaryFactor(user);
        db.sessionUserId = user.id;
        persist();
        return { twofaRequired: false } as LoginResult;
      }),

      loginTelegramStart: () => call(() => newLinkCode('LOGIN')),

      loginTelegramComplete: (b) => call(() => {
        const link = takeLinkByConfirm(b.linkCode, 'LOGIN', b.confirmToken);
        const name = (link.telegramUsername ?? '').toLowerCase();
        const user = db.users.find((u) => u.telegramUsername?.toLowerCase() === name);
        if (!user) return fail('INVALID_CREDENTIALS', 'No Halley account for that Telegram — create one first', undefined, 401);
        return afterPrimaryFactor(user);
      }),

      passkeyRegisterOptions: (b) => call(() => {
        const handle = userHandleSchema.safeParse(b.userHandle);
        if (!handle.success) return fail('INVALID_HANDLE', handle.error.issues[0].message, 'userHandle');
        const userHandle = handle.data.toLowerCase();
        if (db.users.some((u) => u.userHandle?.toLowerCase() === userHandle)) {
          return fail('HANDLE_TAKEN', 'That username is taken', 'userHandle');
        }
        const challenge = uid().replace(/-/g, '');
        const userId = uid();
        passkeyReg.set(challenge, { userId, userHandle, challenge, expiresAt: now() + 5 * 60_000 });
        return {
          challenge,
          rp: { name: 'Halley', id: 'localhost' },
          user: { id: userId, name: userHandle, displayName: userHandle },
          pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
          authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred', authenticatorAttachment: 'platform' },
          attestation: 'none',
          timeout: 60_000,
        };
      }),

      passkeyRegisterVerify: (b) => call(async () => {
        const handle = userHandleSchema.safeParse(b.userHandle);
        if (!handle.success) return fail('INVALID_HANDLE', handle.error.issues[0].message, 'userHandle');
        const userHandle = handle.data.toLowerCase();
        const response = b.response as { id?: string; response?: { clientDataJSON?: string }; mock?: boolean };
        const challenge =
          response?.mock ? [...passkeyReg.values()].find((p) => p.userHandle === userHandle)?.challenge ?? null
            : challengeFromClientData(response?.response?.clientDataJSON);
        const pending = challenge ? passkeyReg.get(challenge) : undefined;
        if (!pending || pending.userHandle !== userHandle || pending.expiresAt < now()) {
          return fail('CHALLENGE_EXPIRED', 'Passkey setup expired — try again', 'code');
        }
        passkeyReg.delete(pending.challenge);
        const credentialId = typeof response?.id === 'string' && response.id ? response.id : `mock-cred-${uid()}`;
        const { recoveryCode } = await newUser({
          id: pending.userId,
          authMethod: 'PASSKEY',
          userHandle,
          passwordHash: null,
          telegramUsername: null,
          passkeys: [{
            id: uid(),
            credentialId,
            deviceLabel: b.deviceLabel ?? 'Passkey',
            createdAt: now(),
            lastUsedAt: null,
          }],
        });
        return { recoveryCode };
      }),

      passkeyLoginOptions: (b) => call(() => {
        const handle = b?.userHandle?.trim().toLowerCase();
        const user = handle ? db.users.find((u) => u.userHandle?.toLowerCase() === handle) : undefined;
        const challenge = uid().replace(/-/g, '');
        passkeyAuth.set(challenge, { challenge, userId: user?.id ?? null, expiresAt: now() + 5 * 60_000 });
        return {
          challenge,
          timeout: 60_000,
          rpId: 'localhost',
          userVerification: 'preferred',
          allowCredentials: (user?.passkeys ?? []).map((p) => ({ id: p.credentialId, type: 'public-key' })),
        };
      }),

      passkeyLoginVerify: (b) => call(() => {
        const response = b.response as { id?: string; response?: { clientDataJSON?: string }; mock?: boolean };
        const challenge =
          response?.mock ? [...passkeyAuth.keys()][0] ?? null
            : challengeFromClientData(response?.response?.clientDataJSON);
        const pending = challenge ? passkeyAuth.get(challenge) : undefined;
        if (!pending || pending.expiresAt < now()) {
          return fail('CHALLENGE_EXPIRED', 'Passkey login expired — try again', 'code');
        }
        passkeyAuth.delete(pending.challenge);
        let user = response?.id
          ? db.users.find((u) => (u.passkeys ?? []).some((p) => p.credentialId === response.id))
          : undefined;
        if (!user && response?.mock && pending.userId) user = db.users.find((u) => u.id === pending.userId);
        if (!user && response?.mock) user = db.users.find((u) => u.authMethod === 'PASSKEY' || (u.passkeys?.length ?? 0) > 0);
        if (!user) return fail('INVALID_CREDENTIALS', 'Unknown passkey', undefined, 401);
        if (pending.userId && pending.userId !== user.id) {
          return fail('INVALID_CREDENTIALS', 'Passkey does not match that username', undefined, 401);
        }
        const cred = user.passkeys?.find((p) => p.credentialId === response?.id) ?? user.passkeys?.[0];
        if (cred) cred.lastUsedAt = now();
        persist();
        return afterPrimaryFactor(user);
      }),

      twofaVerify: (b) => call(() => {
        const c = takeChallenge(b.challengeId, 'TWOFA');
        const user = db.users.find((u) => u.id === c.userId);
        if (!user?.twofaMethod) return fail('INVALID_CODE', 'That code isn’t right', 'code');
        checkSecondFactor(user, user.twofaMethod, b.code);
        challenges.delete(b.challengeId);
        db.sessionUserId = user.id;
        persist();
      }),

      twofaResend: (b) => call(() => {
        if (!challenges.has(b.challengeId)) fail('CHALLENGE_EXPIRED', 'That code expired — start again', 'code');
      }),

      recover: (b) => call(async () => {
        if (!recoveryCodeWellFormed(b.recoveryCode)) return fail('INVALID_RECOVERY', 'Recovery codes are 16 characters', 'recoveryCode');
        const code = normalizeRecoveryCode(b.recoveryCode);
        for (const u of db.users) {
          if (await verifySecret(code, u.recoveryHash)) {
            const resetToken = uid();
            resetTokens.set(resetToken, { userId: u.id, expiresAt: now() + 10 * 60_000 });
            return { resetToken };
          }
        }
        return fail('INVALID_RECOVERY', 'That recovery code doesn’t match an account', 'recoveryCode');
      }),

      recoverPassword: (b) => call(async () => {
        const t = resetTokens.get(b.resetToken);
        const user = t && t.expiresAt >= now() ? db.users.find((u) => u.id === t.userId) : undefined;
        if (!user) return fail('RESET_EXPIRED', 'That took too long — enter your recovery code again');
        const pw = passwordSchema.safeParse(b.password);
        if (!pw.success) return fail('WEAK_PASSWORD', pw.error.issues[0].message, 'password');
        resetTokens.delete(b.resetToken);
        // Single use: the old code dies here and a fresh one is issued (§6.7).
        const recoveryCode = generateRecoveryCode();
        user.recoveryHash = await hashSecret(normalizeRecoveryCode(recoveryCode));
        user.passwordHash = await hashSecret(pw.data);
        user.authMethod = 'PASSWORD';
        user.userHandle ??= user.telegramUsername ?? `user_${user.id.slice(0, 6)}`;
        // Recovery proves ownership but the second factor may be what was lost.
        user.twofaMethod = null;
        user.totpSecret = null;
        db.sessionUserId = user.id;
        persist();
        return { recoveryCode, userHandle: user.userHandle };
      }),

      logout: () => call(() => {
        db.sessionUserId = null;
        persist();
      }),
    },

    me: {
      get: () => call(() => toMe(currentUser())),
      patch: (p) => call(() => {
        const u = currentUser();
        u.prefs = { ...u.prefs, ...p };
        persist();
        return toMe(u);
      }),
    },

    security: {
      get: () => call(() => {
        const u = currentUser();
        return {
          authMethod: u.authMethod, twofaMethod: u.twofaMethod, telegramLinked: !!u.telegramUsername,
          passkeys: (u.passkeys ?? []).map((p) => ({
            id: p.id, deviceLabel: p.deviceLabel, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt,
          })),
          sessions: [{ id: 'current', deviceLabel: 'This device', createdAt: u.createdAt, current: true }],
        };
      }),
      changePassword: (b) => call(async () => {
        const u = currentUser();
        const pw = passwordSchema.safeParse(b.password);
        if (!pw.success) return fail('WEAK_PASSWORD', pw.error.issues[0].message, 'password');
        u.passwordHash = await hashSecret(pw.data);
        persist();
      }),
      regenerateRecovery: () => call(async () => {
        const u = currentUser();
        const recoveryCode = generateRecoveryCode();
        u.recoveryHash = await hashSecret(normalizeRecoveryCode(recoveryCode));
        persist();
        return { recoveryCode };
      }),
      totpSetup: () => call(() => {
        const u = currentUser();
        u.pendingTotpSecret = generateTotpSecret();
        persist();
        return { secret: u.pendingTotpSecret, otpauthUrl: otpauthUrl(u.pendingTotpSecret, u.userHandle ?? u.telegramUsername ?? 'wallet') };
      }),
      totpEnable: (b) => call(() => {
        const u = currentUser();
        if (!u.pendingTotpSecret || !totpVerify(u.pendingTotpSecret, b.code, now())) {
          return fail('INVALID_CODE', 'That code isn’t right — check your authenticator app', 'code');
        }
        u.totpSecret = u.pendingTotpSecret;
        u.pendingTotpSecret = null;
        u.twofaMethod = 'TOTP';
        persist();
      }),
      telegramLinkStart: () => call(() => newLinkCode('LINK_2FA', currentUser().id)),
      telegramLinkVerify: (b) => call(() => {
        const u = currentUser();
        takeLinkCode(b.linkCode, 'LINK_2FA', b.code);
        u.telegramUsername ??= 'halley_demo';
        u.twofaMethod = 'TELEGRAM';
        persist();
      }),
      telegramLinkComplete: (b) => call(() => {
        const u = currentUser();
        const link = takeLinkByConfirm(b.linkCode, 'LINK_2FA', b.confirmToken);
        u.telegramUsername = link.telegramUsername ?? u.telegramUsername ?? 'halley_demo';
        u.twofaMethod = 'TELEGRAM';
        persist();
      }),
      removePasskey: (id) => call(() => {
        const u = currentUser();
        const before = u.passkeys?.length ?? 0;
        u.passkeys = (u.passkeys ?? []).filter((p) => p.id !== id);
        if (u.passkeys.length === before) return fail('NOT_FOUND', 'Passkey not found', undefined, 404);
        persist();
      }),
      disable2fa: () => call(() => {
        const u = currentUser();
        u.twofaMethod = null;
        u.totpSecret = null;
        persist();
      }),
    },

    accounts: {
      list: () => call(() => {
        const u = currentUser();
        return db.accounts.filter((a) => a.userId === u.id).sort((a, b) => a.index - b.index).map(summary);
      }),
      create: (b) => call(() => {
        const u = currentUser();
        const count = db.accounts.filter((a) => a.userId === u.id).length;
        const a = createAccount(u.id, b.name.trim().slice(0, 40) || `Account ${count + 1}`, 'SUB');
        persist();
        return summary(a);
      }),
      rename: (id, name) => call(() => {
        const a = ownAccount(id);
        const n = name.trim().slice(0, 40);
        if (!n) return fail('INVALID_NAME', 'Enter a name', 'name');
        a.name = n;
        persist();
        return summary(a);
      }),
      balances: (id) => call(() => {
        ownAccount(id);
        return ALL_ASSETS.map((a) => {
          const amount = ledger.userBalance(id, a.symbol);
          const price = priceAt(a.symbol);
          return {
            asset: a.symbol, kind: a.kind, amount: amount.toFixed(), price: D(price).toSignificantDigits(12).toFixed(),
            change24h: change24h(a.symbol), valueUsd: amount.mul(price).toDecimalPlaces(2).toFixed(),
          };
        });
      }),
      activity: (id) => call(() => {
        ownAccount(id);
        return db.activity.filter((x) => x.accountId === id).sort((a, b) => b.ts - a.ts);
      }),
      depositAddress: (id, asset, chain) => call(() => {
        const a = ownAccount(id);
        if (!getCrypto(asset).chains.includes(chain)) return fail('UNSUPPORTED_CHAIN', `${asset} isn’t available on ${CHAINS[chain].name}`);
        const c = CHAINS[chain];
        return {
          address: depositAddressFor(a.id, chain), chain, standard: c.standard,
          note: `Send only ${asset} on ${c.name} (${c.standard}) to this address. It credits your ${a.name} balance after 1 confirmation. Demo address — don’t send real funds.`,
        };
      }),
    },

    activity: {
      get: (id) => call(() => {
        const u = currentUser();
        const item = db.activity.find((x) => x.id === id);
        if (!item || !db.accounts.some((a) => a.id === item.accountId && a.userId === u.id)) {
          return fail('NOT_FOUND', 'Activity not found', undefined, 404);
        }
        return item;
      }),
    },

    assets: { stats: (symbol) => call(() => (currentUser(), assetStats(symbol))) },
    prices: { get: () => call(() => priceMap(now())) },

    imports: {
      preview: (b) => call(() => {
        const u = currentUser();
        const secret = b.secret.trim();
        const words = secret.split(/\s+/).filter(Boolean);
        const isKey = /^(0x)?[0-9a-fA-F]{64}$/.test(secret);
        if (b.kind === 'MNEMONIC' && words.length !== 12 && words.length !== 24) return fail('INVALID_SECRET', 'Enter all 12 or 24 words', 'secret');
        if (b.kind === 'PRIVATE_KEY' && !isKey) return fail('INVALID_SECRET', 'Key should be 64 hex characters', 'secret');

        // The mock never derives keys: simulated balances are keyed off a hash and the
        // secret is dropped as soon as this function returns (§3.7).
        const h = fnv(secret);
        const amounts: Partial<Record<CryptoSymbol, number>> =
          b.kind === 'MNEMONIC'
            ? { USDT: h % 1500, TRX: h % 9000, SOL: (h % 400) / 10, BNB: (h % 30) / 10 }
            : secret.startsWith('0x')
              ? { USDT: h % 900, BNB: (h % 50) / 10 }
              : { USDT: h % 900, TRX: h % 9000 };
        const chainFor = (sym: CryptoSymbol): ChainId =>
          sym === 'USDT' ? (b.kind === 'PRIVATE_KEY' && secret.startsWith('0x') ? 'bnb' : 'tron') : getCrypto(sym).chains[0];
        const importId = uid();
        const found: ImportFound[] = CRYPTO_ASSETS.filter((a) => (amounts[a.symbol] ?? 0) > 0).map((a) => ({
          chain: chainFor(a.symbol), asset: a.symbol, amount: toWire(amounts[a.symbol]!, a.decimals),
          address: mockAddress(chainFor(a.symbol), `import:${importId}`),
        }));
        imports.set(importId, { userId: u.id, name: b.name, found });
        return { importId, found };
      }),
      confirm: (importId) => call(() => {
        const u = currentUser();
        const imp = imports.get(importId);
        if (!imp || imp.userId !== u.id) return fail('NOT_FOUND', 'Import expired — scan the wallet again', undefined, 404);
        imports.delete(importId);
        const a = createAccount(u.id, imp.name.trim().slice(0, 40) || 'Imported wallet', 'IMPORTED');
        if (imp.found.length) {
          post('IMPORT_SWEEP', imp.found.flatMap((f) => [
            { account: acc.user(a.id, f.asset), amount: pos(f.amount) },
            { account: acc.custodyHot(f.chain, f.asset), amount: neg(f.amount) },
          ]), { refId: importId });
        }
        const totalUsd = imp.found.reduce((s, f) => s.plus(D(f.amount).mul(priceAt(f.asset))), D(0));
        addActivity({
          accountId: a.id, type: 'IMPORT', title: 'Imported wallet swept', status: 'DONE', direction: 1,
          sub: imp.found.map((f) => `${fmtBal(f.amount)} ${f.asset}`).join(', ') || 'No balances found',
          asset: 'USD', amount: totalUsd.toDecimalPlaces(2).toFixed(),
          detail: { accountName: a.name, method: 'Swept into custody' },
        });
        persist();
        return { accountId: a.id };
      }),
    },

    quotes: {
      create: (b) => call(() => {
        const u = currentUser();
        ownAccount(b.accountId);
        if (b.fromAsset === b.toAsset) return fail('SAME_ASSET', 'Pick two different assets');
        const amountIn = parseAmount(b.amountIn, b.fromAsset);
        const q = computeQuote({
          priceFromUsd: priceAt(b.fromAsset), priceToUsd: priceAt(b.toAsset), amountIn,
          spreadBps: SPREAD_BPS.CONVERT, toDecimals: getAsset(b.toAsset).decimals,
        });
        const quote = {
          quoteId: uid(), fromAsset: b.fromAsset, toAsset: b.toAsset, amountIn, rate: q.rate,
          amountOut: q.amountOut, expiresAt: now() + QUOTE_TTL_MS,
        };
        quotes.set(quote.quoteId, { ...quote, userId: u.id, accountId: b.accountId, spreadRevenue: q.spreadRevenue });
        return quote;
      }),
    },

    conversions: {
      create: (b, key) => call(() => idempotent(key, () => {
        const u = currentUser();
        const q = quotes.get(b.quoteId);
        if (!q || q.userId !== u.id) return fail('QUOTE_NOT_FOUND', 'That rate expired — try again');
        if (q.usedAt) return fail('QUOTE_USED', 'That rate was already used');
        if (q.expiresAt < now()) return fail('QUOTE_EXPIRED', 'That rate expired — try again');
        if (D(q.amountOut).lte(0)) return fail('AMOUNT_TOO_SMALL', 'That amount is too small to convert', 'amount');
        const a = ownAccount(q.accountId);
        const conversionId = uid();
        post('CONVERSION', [
          { account: acc.user(a.id, q.fromAsset), amount: neg(q.amountIn) },
          { account: acc.treasury(q.fromAsset), amount: pos(q.amountIn) },
          { account: acc.treasury(q.toAsset), amount: neg(D(q.amountOut).plus(q.spreadRevenue)) },
          { account: acc.user(a.id, q.toAsset), amount: pos(q.amountOut) },
          { account: acc.revenueSpread(q.toAsset), amount: pos(q.spreadRevenue) },
        ], { refId: conversionId });
        q.usedAt = now();

        const fromFiat = isFiat(q.fromAsset);
        const toFiat = isFiat(q.toAsset);
        const item = addActivity({
          accountId: a.id, type: 'CONVERSION', status: 'DONE', direction: 1, asset: q.toAsset, amount: q.amountOut,
          title: fromFiat ? `Bought ${q.toAsset}` : toFiat ? `Sold ${q.fromAsset}` : `Swapped ${q.fromAsset} → ${q.toAsset}`,
          sub: fromFiat || toFiat ? `Instant conversion · ${fmtAssetAmount(q.fromAsset, q.amountIn)} ${q.fromAsset}` : 'Instant swap',
          detail: { accountName: a.name, rate: `1 ${q.fromAsset} = ${fmtAssetAmount(q.toAsset, q.rate)} ${q.toAsset}` },
        });
        emit({ type: 'balance.updated', accountId: a.id });
        return { conversionId, activityId: item.id };
      })),
    },

    withdrawals: {
      preview: (b) => call(() => {
        ownAccount(b.accountId);
        const nonce = db.outboundNonce[b.chain] ?? 1;
        return { fromAddress: outboundAddressFor(b.chain, nonce), etaText: CHAINS[b.chain].speed };
      }),
      create: (b, key) => call(() => idempotent(key, () => {
        const a = ownAccount(b.accountId);
        if (!isCrypto(b.asset) || !getCrypto(b.asset).chains.includes(b.chain)) {
          return fail('UNSUPPORTED_CHAIN', `${b.asset} isn’t available on ${CHAINS[b.chain]?.name ?? b.chain}`, 'chain');
        }
        const toAddress = b.toAddress.trim();
        if (!validateAddress(b.chain, toAddress)) {
          return fail('INVALID_ADDRESS', `That doesn’t look like a ${CHAINS[b.chain].name} address`, 'toAddress');
        }
        const amount = parseAmount(b.amount, b.asset);
        const id = uid();
        post('WITHDRAWAL_RESERVE', [
          { account: acc.user(a.id, b.asset), amount: neg(amount) },
          { account: acc.pendingWithdrawal(b.asset), amount: pos(amount) },
        ], { refId: id });

        // One-time outbound address: consumed here, never handed out again (§3.5).
        const nonce = db.outboundNonce[b.chain] ?? 1;
        db.outboundNonce[b.chain] = nonce + 1;
        const fromAddress = outboundAddressFor(b.chain, nonce);
        const txid = mockTxid(b.chain, id);
        const c = CHAINS[b.chain];
        const item = addActivity({
          accountId: a.id, type: 'WITHDRAWAL', status: 'PENDING', direction: -1, asset: b.asset, amount,
          title: `Sent ${b.asset}`, sub: `${c.name} · to ${shortAddr(toAddress)}`,
          detail: {
            accountName: a.name, chain: b.chain, toAddress, fromAddress, fromIsOneTime: true, txid,
            explorerUrl: c.explorerTx + txid, explorerName: c.explorerName,
          },
        });
        db.pending.push({ id, kind: 'WITHDRAWAL', activityId: item.id, settleAt: now() + WITHDRAWAL_SETTLE_MS, accountId: a.id, asset: b.asset, chain: b.chain, amount });
        emit({ type: 'balance.updated', accountId: a.id });
        return { id, status: 'REQUESTED' as const, fromAddress, etaText: c.speed, activityId: item.id };
      })),
    },

    cash: {
      instructions: (b) => call(() => {
        const a = ownAccount(b.accountId);
        const rail = RAILS[b.currency];
        return {
          rail: rail.name, reference: depositReference(a, b.currency), timing: rail.depositTiming,
          minAmount: String(rail.minDeposit),
          fields: DEPOSIT_INSTRUCTIONS[b.currency].map(([label, value]) => ({ label, value })),
        };
      }),
      deposit: (b, key) => call(() => idempotent(key, () => {
        const a = ownAccount(b.accountId);
        const rail = RAILS[b.currency];
        const amount = parseAmount(b.amount, b.currency);
        if (D(amount).lt(rail.minDeposit)) {
          return fail('BELOW_MINIMUM', `Minimum deposit is ${getFiat(b.currency).sign}${fmt(rail.minDeposit, 0)}`, 'amount');
        }
        const id = uid();
        const reference = depositReference(a, b.currency);
        const item = addActivity({
          accountId: a.id, type: 'FIAT_IN', status: 'PENDING', direction: 1, asset: b.currency, amount,
          title: `Deposit ${b.currency}`, sub: rail.name, detail: { accountName: a.name, method: rail.name, reference },
        });
        db.pending.push({ id, kind: 'FIAT_IN', activityId: item.id, settleAt: now() + FIAT_SETTLE_MS, accountId: a.id, asset: b.currency, amount });
        return { fiatTransferId: id, reference, status: 'PENDING' as const, etaText: rail.depositTiming, activityId: item.id };
      })),
      beneficiaries: (currency) => call(() => {
        const u = currentUser();
        return db.beneficiaries.filter((x) => x.userId === u.id && x.currency === currency).map(({ userId: _u, ...rest }) => rest);
      }),
      withdraw: (b, key) => call(() => idempotent(key, () => {
        const u = currentUser();
        const a = ownAccount(b.accountId);
        const rail = RAILS[b.currency];
        const amount = parseAmount(b.amount, b.currency);
        let details: BeneficiaryDetails;
        if (b.beneficiaryId) {
          const saved = db.beneficiaries.find((x) => x.id === b.beneficiaryId && x.userId === u.id && x.currency === b.currency);
          if (!saved) return fail('NOT_FOUND', 'Saved account not found', 'beneficiaryId', 404);
          details = saved.details;
        } else {
          const parsed = beneficiaryDetails.safeParse(b.beneficiary);
          if (!parsed.success) return fail('INVALID_BENEFICIARY', 'Check the bank details', 'beneficiary');
          details = parsed.data;
        }
        const id = uid();
        post('FIAT_OUT_RESERVE', [
          { account: acc.user(a.id, b.currency), amount: neg(amount) },
          { account: acc.pendingWithdrawal(b.currency), amount: pos(amount) },
        ], { refId: id });
        if (b.save && !b.beneficiaryId) {
          db.beneficiaries.push({ id: uid(), userId: u.id, currency: b.currency, rail: details.rail, holderName: details.holderName, details, verified: false });
        }
        const dest = beneficiaryShort(details);
        const reference = 'HAL-WDR-' + String(now()).slice(-5);
        const item = addActivity({
          accountId: a.id, type: 'FIAT_OUT', status: 'PENDING', direction: -1, asset: b.currency, amount,
          title: `Withdraw ${b.currency}`, sub: `${rail.name} · ${dest}`,
          detail: { accountName: a.name, method: `${rail.name} → ${details.holderName} · ${dest}`, reference },
        });
        db.pending.push({ id, kind: 'FIAT_OUT', activityId: item.id, settleAt: now() + FIAT_SETTLE_MS, accountId: a.id, asset: b.currency, amount });
        emit({ type: 'balance.updated', accountId: a.id });
        return { fiatTransferId: id, reference, status: 'PENDING' as const, etaText: rail.withdrawTiming, activityId: item.id };
      })),
    },

    cards: (() => {
      const rows: (HalleyCard & { userId: string; bal: number })[] = [];
      const mine = () => {
        const u = currentUser();
        return rows.filter((c) => c.userId === u.id);
      };
      return {
        list: (accountId: string) => call(() => mine().filter((c) => c.accountId === accountId).map(({ userId: _u, bal, ...c }) => ({ ...c, balanceUsd: String(bal) }))),
        get: (id: string) => call(() => {
          const c = mine().find((x) => x.id === id) ?? fail('NOT_FOUND', 'Card not found');
          const { userId: _u, bal, ...rest } = c;
          return { ...rest, balanceUsd: String(bal) };
        }),
        issue: (b) => call(() => {
          const u = currentUser();
          const a = db.accounts.find((x) => x.id === b.accountId && x.userId === u.id) ?? fail('NOT_FOUND', 'Account not found');
          const load = Number(b.loadUsd || '0');
          const charge = 2 + load + load * 0.02;
          const v = parseAmount(String(charge), 'USDT');
          post('ADJUSTMENT', [{ account: acc.user(a.id, 'USDT'), amount: neg(v) }, { account: acc.treasury('USDT'), amount: pos(v) }]);
          const last4 = String(1000 + (fnv(uid()) % 9000));
          const card: HalleyCard & { userId: string; bal: number } = {
            id: uid(), userId: u.id, accountId: a.id, last4, bin: b.bin ?? '489517',
            brand: (b.bin === '557213' ? 'mastercard' : 'visa'), type: b.type ?? 'virtual', status: 'active',
            balanceUsd: String(load), applePay: 'ready', googlePay: 'ready', createdAt: now(), bal: load,
          };
          rows.push(card);
          persist();
          emit({ type: 'balance.updated', accountId: a.id });
          const { userId: _u, bal, ...rest } = card;
          return { ...rest, balanceUsd: String(bal) };
        }),
        load: (id, amountUsd) => call(() => {
          const c = mine().find((x) => x.id === id) ?? fail('NOT_FOUND', 'Card not found');
          const n = Number(amountUsd);
          const charge = n * 1.02;
          const v = parseAmount(String(charge), 'USDT');
          post('ADJUSTMENT', [{ account: acc.user(c.accountId, 'USDT'), amount: neg(v) }, { account: acc.treasury('USDT'), amount: pos(v) }]);
          c.bal += n;
          persist();
          emit({ type: 'balance.updated', accountId: c.accountId });
          return { cardId: c.id, loadedUsd: String(n), chargedUsd: String(charge), newCardBalanceUsd: String(c.bal) };
        }),
        unload: (id) => call(() => {
          const c = mine().find((x) => x.id === id) ?? fail('NOT_FOUND', 'Card not found');
          const n = c.bal;
          const v = parseAmount(String(n), 'USDT');
          post('ADJUSTMENT', [{ account: acc.user(c.accountId, 'USDT'), amount: pos(v) }, { account: acc.treasury('USDT'), amount: neg(v) }]);
          c.bal = 0;
          persist();
          emit({ type: 'balance.updated', accountId: c.accountId });
          return { cardId: c.id, unloadedUsd: String(n) };
        }),
        freeze: (id) => call(() => {
          const c = mine().find((x) => x.id === id) ?? fail('NOT_FOUND', 'Card not found');
          c.status = 'frozen';
          const { userId: _u, bal, ...rest } = c;
          return { ...rest, balanceUsd: String(bal) };
        }),
        unfreeze: (id) => call(() => {
          const c = mine().find((x) => x.id === id) ?? fail('NOT_FOUND', 'Card not found');
          c.status = 'active';
          const { userId: _u, bal, ...rest } = c;
          return { ...rest, balanceUsd: String(bal) };
        }),
        cancel: (id) => call(() => {
          const c = mine().find((x) => x.id === id) ?? fail('NOT_FOUND', 'Card not found');
          c.status = 'cancelled';
          const { userId: _u, bal, ...rest } = c;
          return { ...rest, balanceUsd: String(bal) };
        }),
        pan: (id) => call(() => {
          const c = mine().find((x) => x.id === id) ?? fail('NOT_FOUND', 'Card not found');
          return { pan: `${c.bin} **** ${c.last4}`, cvv: '347', expiresAt: '2029-08', auditId: 'audit_mock' };
        }),
        transactions: () => call(() => []),
      };
    })(),
    stream: {
      subscribe(cb) {
        listeners.add(cb);
        return () => void listeners.delete(cb);
      },
    },

    dev: {
      reset() {
        opts.store.removeItem(DB_KEY);
        db = loadDb(opts.store);
        ledger = new Ledger();
        quotes.clear(); challenges.clear(); linkCodes.clear(); resetTokens.clear(); imports.clear();
      },
      simulateDeposit: (accountId, asset, chain, amount) => call(() => {
        const a = db.accounts.find((x) => x.id === accountId) ?? fail('NOT_FOUND', 'Account not found');
        const v = parseAmount(amount, asset);
        const c = CHAINS[chain];
        const id = uid();
        post('DEPOSIT', [
          { account: acc.user(a.id, asset), amount: pos(v) },
          { account: acc.custodyHot(chain, asset), amount: neg(v) },
        ], { refId: id });
        const from = mockAddress(chain, `external:${id}`);
        const txid = mockTxid(chain, id);
        addActivity({
          accountId: a.id, type: 'DEPOSIT', status: 'DONE', direction: 1, asset, amount: v,
          title: `Received ${asset}`, sub: `${c.name} · from ${shortAddr(from)}`,
          detail: { accountName: a.name, chain, fromAddress: from, toAddress: depositAddressFor(a.id, chain), txid, explorerUrl: c.explorerTx + txid, explorerName: c.explorerName },
        });
        persist();
        emit({ type: 'balance.updated', accountId: a.id });
      }),
      tick,
    },
  };

  return api;
}
