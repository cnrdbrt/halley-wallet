// REST + WebSocket client for apps/api (HALLEY-SPEC §5). Access JWT lives in memory only;
// the rotating refresh token is an HttpOnly cookie the browser sends with `credentials: include`.
// NOTE: written against the spec — it has not run against a live API yet (apps/api is M0/M1 work).
import type { ApiErrorBody, LoginResult, StreamEvent } from '@halley/shared';
import { ApiError, type HalleyApi } from './api';

export function createHttpApi(baseUrl: string): HalleyApi {
  let access: string | null = null;

  async function raw(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<Response> {
    return fetch(baseUrl + path, {
      method,
      credentials: 'include',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(access ? { Authorization: `Bearer ${access}` } : {}),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  }

  async function refresh(): Promise<boolean> {
    const res = await raw('POST', '/auth/refresh');
    if (!res.ok) {
      access = null;
      return false;
    }
    access = ((await res.json()) as { access: string }).access;
    return true;
  }

  async function req<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    let res = await raw(method, path, body, idempotencyKey);
    if (res.status === 401 && access && (await refresh())) res = await raw(method, path, body, idempotencyKey);
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as ApiErrorBody | null;
      throw new ApiError(err?.error.code ?? 'HTTP_' + res.status, err?.error.message ?? 'Something went wrong', err?.error.field, res.status);
    }
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  }

  /** Auth endpoints return the access token alongside their payload; keep it, pass the rest on. */
  async function authed<T>(path: string, body?: unknown): Promise<T> {
    const out = await req<T & { access?: string }>('POST', path, body);
    if (out && typeof out === 'object' && out.access) access = out.access;
    return out;
  }
  const loginResult = (r: { twofaRequired?: boolean; challengeId?: string; twofaMethod?: 'TOTP' | 'TELEGRAM' }): LoginResult =>
    r.twofaRequired && r.challengeId
      ? { twofaRequired: true, challengeId: r.challengeId, twofaMethod: r.twofaMethod ?? 'TOTP' }
      : { twofaRequired: false };

  const q = (params: Record<string, string>) => '?' + new URLSearchParams(params).toString();

  return {
    mode: 'http',
    config: { get: () => req('GET', '/config') },
    auth: {
      restore: refresh,
      signupPassword: (b) => authed('/auth/signup/password', b),
      signupTelegramStart: () => req('POST', '/auth/signup/telegram/start'),
      signupTelegramVerify: (b) => authed('/auth/signup/telegram/verify', b),
      loginPassword: async (b) => loginResult(await authed('/auth/login/password', b)),
      loginTelegramSend: (b) => req('POST', '/auth/login/telegram/send', b),
      loginTelegramVerify: async (b) => loginResult(await authed('/auth/login/telegram/verify', b)),
      twofaVerify: async (b) => void (await authed('/auth/2fa/verify', b)),
      twofaResend: (b) => req('POST', '/auth/2fa/resend', b),
      recover: (b) => req('POST', '/auth/recover', b),
      recoverPassword: (b) => authed('/auth/recover/password', b),
      logout: async () => {
        await req('POST', '/auth/logout').catch(() => undefined);
        access = null;
      },
    },
    me: { get: () => req('GET', '/me'), patch: (p) => req('PATCH', '/me', p) },
    security: {
      get: () => req('GET', '/security'),
      changePassword: (b) => req('POST', '/security/password', b),
      regenerateRecovery: () => req('POST', '/security/recovery/regenerate'),
      totpSetup: () => req('POST', '/security/totp/setup'),
      totpEnable: (b) => req('POST', '/security/totp/enable', b),
      telegramLinkStart: () => req('POST', '/security/telegram/link/start'),
      telegramLinkVerify: (b) => req('POST', '/security/telegram/link/verify', b),
      disable2fa: () => req('DELETE', '/security/2fa'),
    },
    accounts: {
      list: () => req('GET', '/accounts'),
      create: (b) => req('POST', '/accounts', b),
      rename: (id, name) => req('PATCH', `/accounts/${id}`, { name }),
      balances: (id) => req('GET', `/accounts/${id}/balances`),
      activity: (id) => req('GET', `/accounts/${id}/activity`),
      depositAddress: (id, asset, chain) => req('GET', `/accounts/${id}/deposit-address` + q({ asset, chain })),
    },
    activity: { get: (id) => req('GET', `/activity/${id}`) },
    assets: { stats: (symbol) => req('GET', `/assets/${symbol}/stats`) },
    prices: { get: () => req('GET', '/prices') },
    imports: {
      preview: (b) => req('POST', '/imports/preview', b),
      confirm: (id) => req('POST', `/imports/${id}/confirm`),
    },
    quotes: { create: (b) => req('POST', '/quotes', b) },
    conversions: { create: (b, key) => req('POST', '/conversions', b, key) },
    withdrawals: {
      preview: (b) => req('POST', '/withdrawals/preview', b),
      create: (b, key) => req('POST', '/withdrawals', b, key),
    },
    cash: {
      instructions: (b) => req('GET', '/cash/instructions' + q({ accountId: b.accountId, currency: b.currency, amount: b.amount })),
      deposit: (b, key) => req('POST', '/cash/deposits', b, key),
      beneficiaries: (currency) => req('GET', '/beneficiaries' + q({ currency })),
      withdraw: (b, key) => req('POST', '/cash/withdrawals', b, key),
    },
    orchestrator: {
      account: (userId) => req('GET', `/orchestrator/users/${userId}`),
      list: (userId) => req('GET', '/orchestrator/operations' + (userId ? q({ userId }) : '')),
      openPayin: (b) => req('POST', '/orchestrator/payins', b),
      payinReceived: (id, amount) => req('POST', `/orchestrator/payins/${id}/received`, { amount }),
      openDeposit: (b) => req('POST', '/orchestrator/deposits', b),
      depositReceived: (id, b) => req('POST', `/orchestrator/deposits/${id}/received`, b),
      accredit: (id, operatorId) => req('POST', `/orchestrator/operations/${id}/accredit`, { operatorId }),
      swap: (b) => req('POST', '/orchestrator/swaps', b),
      openUsdt: (userId) => req('POST', '/orchestrator/usdt/addresses', { userId }),
      usdtInbound: (b) => req('POST', '/orchestrator/usdt/inbounds', b),
      payoutCrypto: (b) => req('POST', '/orchestrator/payouts/crypto', b),
      payoutPesos: (b) => req('POST', '/orchestrator/payouts/pesos', b),
    },
    cards: {
      list: (accountId) => req('GET', '/cards' + q({ accountId })),
      get: (id) => req('GET', `/cards/${id}`),
      issue: (b, key) => req('POST', '/cards', b, key),
      load: (id, amountUsd, key) => req('POST', `/cards/${id}/load`, { amountUsd }, key),
      unload: (id, amountUsd, key) => req('POST', `/cards/${id}/unload`, { amountUsd }, key),
      freeze: (id, key) => req('POST', `/cards/${id}/freeze`, {}, key),
      unfreeze: (id, key) => req('POST', `/cards/${id}/unfreeze`, {}, key),
      cancel: (id, key) => req('POST', `/cards/${id}/cancel`, {}, key),
      pan: (id) => req('GET', `/cards/${id}/pan`),
      transactions: (id) => req('GET', `/cards/${id}/transactions`),
    },
    stream: {
      subscribe(cb) {
        let ws: WebSocket | null = null;
        let closed = false;
        let retry = 1000;
        const open = async () => {
          if (closed) return;
          try {
            // Browsers can't set headers on WebSockets, so the API hands out a short-lived ticket.
            const { ticket } = await req<{ ticket: string }>('POST', '/stream/ticket');
            ws = new WebSocket(baseUrl.replace(/^http/, 'ws') + '/stream' + q({ ticket }));
            ws.onopen = () => (retry = 1000);
            ws.onmessage = (m) => cb(JSON.parse(m.data as string) as StreamEvent);
            ws.onclose = () => !closed && setTimeout(open, (retry = Math.min(retry * 2, 30_000)));
          } catch {
            if (!closed) setTimeout(open, (retry = Math.min(retry * 2, 30_000)));
          }
        };
        void open();
        return () => {
          closed = true;
          ws?.close();
        };
      },
    },
  };
}
