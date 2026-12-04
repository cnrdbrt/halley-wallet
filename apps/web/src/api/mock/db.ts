// Persistence for mock mode. Everything lives in one JSON blob so "Reset demo data" is one call.
import type {
  AccentId, AccountKind, ActivityItem, AssetSort, AssetSymbol, AuthMethod, Beneficiary, FiatCode, Journal,
  ThemeId, TwofaMethod,
} from '@halley/shared';

export interface PasskeyRec {
  id: string;
  credentialId: string;
  deviceLabel: string | null;
  createdAt: number;
  lastUsedAt: number | null;
}

export interface UserRec {
  id: string;
  userHandle: string | null;
  authMethod: AuthMethod;
  /** `salt:hash` (scrypt). Plain passwords and recovery codes are never stored, even in the mock. */
  passwordHash: string | null;
  recoveryHash: string;
  telegramUsername: string | null;
  twofaMethod: TwofaMethod | null;
  totpSecret: string | null;
  pendingTotpSecret: string | null;
  passkeys: PasskeyRec[];
  kycTier: number;
  prefs: {
    displayCurrency: FiatCode;
    theme: ThemeId;
    accent: AccentId;
    hideBalances: boolean;
    hiddenAssets: AssetSymbol[];
    assetSort: AssetSort;
  };
  createdAt: number;
}

export interface AccountRec {
  id: string;
  userId: string;
  index: number;
  name: string;
  kind: AccountKind;
  createdAt: number;
}

export type PendingOp =
  | { id: string; kind: 'WITHDRAWAL'; activityId: string; settleAt: number; accountId: string; asset: AssetSymbol; chain: string; amount: string }
  | { id: string; kind: 'FIAT_IN' | 'FIAT_OUT'; activityId: string; settleAt: number; accountId: string; asset: AssetSymbol; amount: string };

export interface Db {
  v: 1;
  users: UserRec[];
  accounts: AccountRec[];
  journals: Journal[];
  activity: ActivityItem[];
  pending: PendingOp[];
  beneficiaries: (Beneficiary & { userId: string })[];
  sessionUserId: string | null;
  outboundNonce: Record<string, number>;
  idempotency: Record<string, { at: number; result: unknown }>;
}

export const emptyDb = (): Db => ({
  v: 1, users: [], accounts: [], journals: [], activity: [], pending: [], beneficiaries: [],
  sessionUserId: null, outboundNonce: {}, idempotency: {},
});

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const memoryStore = (): KeyValueStore => {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
};

export const DB_KEY = 'halley.mock.v1';

export function loadDb(store: KeyValueStore): Db {
  try {
    const raw = store.getItem(DB_KEY);
    if (raw) {
      const db = JSON.parse(raw) as Db;
      if (db.v === 1) {
        for (const u of db.users) {
          if (!Array.isArray(u.passkeys)) u.passkeys = [];
        }
        return db;
      }
    }
  } catch {
    // Corrupt or unavailable storage: start clean.
  }
  return emptyDb();
}

export function saveDb(store: KeyValueStore, db: Db) {
  try {
    store.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    // Storage full or blocked (private mode): the session still works in memory.
  }
}
