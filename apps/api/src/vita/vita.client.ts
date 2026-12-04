// HTTP client for Vita Orchestrator. Paths match https://pumatex.hardallow.online/openapi.json.
// POST /api/payins returns `{ payin, wallet }` (the OpenAPI response schema is empty).

export class VitaError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface VitaPayin {
  id: string;
  wallet_id: string;
  cuit: string;
  amount_ars: number;
  status: string;
  reference: string;
  created_at?: string;
  accredited_at?: string;
}

export interface VitaWallet {
  id: string;
  name: string;
  cvu: string;
  alias: string;
  monthly_limit_usd: number;
  monthly_volume_usd: number;
  current_month_volume_usd: number;
  ars_balance: number;
  available_usd?: number;
  threshold_progress?: number;
}

export interface VitaExternalWallet {
  address: string;
  network: string;
}

export interface VitaWalletBook {
  wallets: VitaWallet[];
  external: VitaExternalWallet[];
  rotation_index: number;
}

export interface VitaDashboard {
  kpis: {
    total_ars_balance?: number;
    monthly_volume_usd?: number;
    pending_payins?: number;
    accredited_payins?: number;
    active_alerts?: number;
  };
  alerts?: { type?: string; wallet?: string; message?: string }[];
  role?: string;
}

export interface VitaCreatePayin {
  payin: VitaPayin;
  wallet: VitaWallet;
}

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

function payin(raw: unknown): VitaPayin {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) throw new VitaError('Vita devolvió un payin sin id', 502);
  return {
    id: o.id,
    wallet_id: str(o.wallet_id),
    cuit: str(o.cuit),
    amount_ars: num(o.amount_ars),
    status: str(o.status) || 'pending',
    reference: str(o.reference),
    created_at: str(o.created_at) || undefined,
    accredited_at: str(o.accredited_at) || undefined,
  };
}

function wallet(raw: unknown): VitaWallet {
  const o = (raw ?? {}) as Record<string, unknown>;
  return {
    id: str(o.id),
    name: str(o.name),
    cvu: str(o.cvu),
    alias: str(o.alias),
    monthly_limit_usd: num(o.monthly_limit_usd, 2500),
    monthly_volume_usd: num(o.monthly_volume_usd),
    current_month_volume_usd: num(o.current_month_volume_usd),
    ars_balance: num(o.ars_balance),
    available_usd: typeof o.available_usd === 'number' ? o.available_usd : undefined,
    threshold_progress: typeof o.threshold_progress === 'number' ? o.threshold_progress : undefined,
  };
}

export class VitaClient {
  constructor(private readonly baseUrl: string) {}

  health() {
    return this.req<{ status?: string }>('GET', '/api/health');
  }

  dashboard() {
    return this.req<VitaDashboard>('GET', '/api/dashboard');
  }

  async wallets(): Promise<VitaWalletBook> {
    const raw = await this.req<Record<string, unknown>>('GET', '/api/wallets');
    const wallets = Array.isArray(raw.wallets) ? raw.wallets.map(wallet).filter((w) => w.id) : [];
    const external = Array.isArray(raw.external)
      ? raw.external.map((row) => {
          const o = (row ?? {}) as Record<string, unknown>;
          return { address: str(o.address), network: str(o.network) || 'TRC20' };
        }).filter((e) => e.address)
      : [];
    return { wallets, external, rotation_index: num(raw.rotation_index) };
  }

  async payins(status?: string): Promise<{ payins: VitaPayin[] }> {
    const q = status ? `?status=${encodeURIComponent(status)}` : '';
    const raw = await this.req<Record<string, unknown>>('GET', `/api/payins${q}`);
    const payins = Array.isArray(raw.payins) ? raw.payins.map(payin) : [];
    return { payins };
  }

  async createPayin(body: { cuit: string; amount_ars: number; reference: string }): Promise<VitaCreatePayin> {
    const raw = await this.req<Record<string, unknown>>('POST', '/api/payins', body);
    const created = payin(raw.payin ?? raw);
    const assigned = wallet(raw.wallet ?? {});
    if (!assigned.id) assigned.id = created.wallet_id;
    return { payin: created, wallet: assigned };
  }

  accredit(payinId: string) {
    return this.req<unknown>('POST', `/api/payins/${encodeURIComponent(payinId)}/accredit`);
  }

  swap(walletId: string) {
    return this.req<unknown>('POST', `/api/wallets/${encodeURIComponent(walletId)}/swap`);
  }

  monthly() {
    return this.req<{ by_wallet?: Record<string, { in_ars?: number; out_usdt?: number; count?: number }> }>('GET', '/api/stats/monthly');
  }

  private async req<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.baseUrl.replace(/\/$/, '') + path, {
        method,
        headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(12_000),
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Vita no respondió';
      throw new VitaError(message, 0);
    }
    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try { parsed = JSON.parse(text); } catch { parsed = text; }
    }
    if (!res.ok) throw new VitaError(vitaErrorMessage(parsed, text, res.status), res.status);
    return parsed as T;
  }
}

function vitaErrorMessage(parsed: unknown, text: string, status: number): string {
  if (parsed && typeof parsed === 'object' && 'detail' in parsed) {
    const detail = (parsed as { detail: unknown }).detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (Array.isArray(detail)) {
      const msgs = detail.map((d) => (d && typeof d === 'object' && 'msg' in d ? String((d as { msg: unknown }).msg) : '')).filter(Boolean);
      if (msgs.length) return msgs.join('; ');
    }
  }
  const trimmed = text.trim();
  return trimmed.slice(0, 300) || `Vita respondió ${status}`;
}
