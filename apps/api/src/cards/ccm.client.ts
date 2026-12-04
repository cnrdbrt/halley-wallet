import { Injectable, Logger } from '@nestjs/common';
import { fail } from '../common/api-exception';

type Json = Record<string, unknown>;

/**
 * Cryptocardium REST v1 — only paths from https://cryptocardium.com/openapi.json
 * and request bodies shown in https://cryptocardium.com/docs.
 */
@Injectable()
export class CcmClient {
  private readonly log = new Logger('Ccm');

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {}

  get enabled() {
    return !!this.apiKey && !!this.baseUrl;
  }

  health() {
    return this.req<Json>('GET', '/system/health');
  }
  limits() {
    return this.req<Json>('GET', '/system/limits');
  }
  balance() {
    return this.req<Json>('GET', '/balance');
  }

  createTopup(body: { asset: string; amount_usd: number; chain?: string }, idem: string) {
    return this.req<Json>('POST', '/topups', body, idem);
  }
  getTopup(id: string) {
    return this.req<Json>('GET', `/topups/${encodeURIComponent(id)}`);
  }
  listTopups() {
    return this.req<Json>('GET', '/topups');
  }
  cancelTopup(id: string, idem: string) {
    return this.req<Json>('POST', `/topups/${encodeURIComponent(id)}/cancel`, {}, idem);
  }

  issueCard(body: { type: 'virtual' | 'physical'; bin: string; load_usd?: number; wallet_provision?: string[] }, idem: string) {
    return this.req<Json>('POST', '/cards', body, idem);
  }
  listCards() {
    return this.req<Json>('GET', '/cards');
  }
  getCard(id: string) {
    return this.req<Json>('GET', `/cards/${encodeURIComponent(id)}`);
  }
  revealPan(id: string) {
    return this.req<{ pan?: string; cvv?: string; expires_at?: string; audit_id?: string }>('GET', `/cards/${encodeURIComponent(id)}/pan`);
  }
  load(id: string, amount_usd: number, idem: string) {
    return this.req<Json>('POST', `/cards/${encodeURIComponent(id)}/load`, { amount_usd }, idem);
  }
  unload(id: string, amount_usd: number | undefined, idem: string) {
    return this.req<Json>('POST', `/cards/${encodeURIComponent(id)}/unload`, amount_usd != null ? { amount_usd } : {}, idem);
  }
  freeze(id: string, idem: string) {
    return this.req<Json>('POST', `/cards/${encodeURIComponent(id)}/freeze`, {}, idem);
  }
  unfreeze(id: string, idem: string) {
    return this.req<Json>('POST', `/cards/${encodeURIComponent(id)}/unfreeze`, {}, idem);
  }
  cancel(id: string, idem: string) {
    return this.req<Json>('POST', `/cards/${encodeURIComponent(id)}/cancel`, {}, idem);
  }
  transactions(id: string) {
    return this.req<Json>('GET', `/cards/${encodeURIComponent(id)}/transactions`);
  }

  createWebhook(body: { url: string; events: string[]; description?: string }, idem: string) {
    return this.req<Json>('POST', '/webhooks', body, idem);
  }

  private async req<T>(method: string, path: string, body?: unknown, idem?: string): Promise<T> {
    if (!this.enabled) fail('CARD_RAIL_OFF', 'Card rail is not configured', undefined, 503);
    const url = this.baseUrl.replace(/\/$/, '') + path;
    let last: Error | undefined;
    for (let attempt = 0; attempt < 3; attempt++) {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 20_000);
      try {
        const res = await fetch(url, {
          method,
          signal: ac.signal,
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            Accept: 'application/json',
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            ...(idem && (method === 'POST' || method === 'PATCH') ? { 'Idempotency-Key': idem } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const text = await res.text();
        let json: Json = {};
        try { json = text ? JSON.parse(text) as Json : {}; } catch { json = { message: text.slice(0, 200) }; }
        if (res.status === 429 || res.status >= 500) {
          last = new Error(`${res.status}`);
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        if (!res.ok) {
          const code = String(json.error ?? 'CCM_' + res.status);
          const msg = String(json.message ?? json.error ?? `Card rail ${res.status}`);
          fail(code, msg, undefined, res.status === 401 || res.status === 403 ? 502 : res.status >= 400 && res.status < 500 ? 400 : 502);
        }
        return json as T;
      } catch (e) {
        if ((e as { status?: number }).status) throw e;
        last = e as Error;
        this.log.warn(`${method} ${path} ${last.message}`);
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      } finally {
        clearTimeout(t);
      }
    }
    return fail('CARD_RAIL_UNAVAILABLE', last?.message ?? 'Card rail unreachable', undefined, 503);
  }
}
