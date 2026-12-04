import type { HalleyCard, HalleyCardPan, PublicConfig } from '@halley/shared';

const KEY = 'halley-card-preview';

export const PREVIEW_BINS: NonNullable<PublicConfig['cards']>['bins'] = [
  { bin: '489517', name: 'Visa Platinum', brand: 'visa', type: 'virtual', bestFor: 'Apple Pay & Google Pay' },
  { bin: '416842', name: 'Visa Business', brand: 'visa', type: 'virtual', bestFor: 'Ads and 3-D Secure' },
  { bin: '557213', name: 'Mastercard World', brand: 'mastercard', type: 'virtual', bestFor: 'Multi-currency' },
  { bin: '472305', name: 'Visa Corporate', brand: 'visa', type: 'virtual', bestFor: 'SaaS and hosting' },
  { bin: '448585', name: 'Visa Gold', brand: 'visa', type: 'physical', bestFor: 'Shipped card' },
];

export const PREVIEW_CATALOG: NonNullable<PublicConfig['cards']> = {
  provider: 'mock',
  issueVirtualUsd: '2',
  loadFeeBps: 200,
  topupMinUsd: 100,
  bins: PREVIEW_BINS,
};

export interface PreviewTx {
  id: string;
  merchant: string;
  amountUsd: string;
  status: string;
  when: string;
}

type Store = { cards: HalleyCard[]; tx: Record<string, PreviewTx[]> };

const seed = (): Store => ({
  cards: [
    {
      id: 'preview-platinum',
      accountId: 'preview',
      last4: '4218',
      bin: '489517',
      brand: 'visa',
      type: 'virtual',
      status: 'active',
      balanceUsd: '186.40',
      applePay: 'ready',
      googlePay: 'ready',
      createdAt: Date.now() - 86400000 * 12,
    },
    {
      id: 'preview-world',
      accountId: 'preview',
      last4: '7731',
      bin: '557213',
      brand: 'mastercard',
      type: 'virtual',
      status: 'frozen',
      balanceUsd: '40.00',
      applePay: 'unsupported',
      googlePay: 'ready',
      createdAt: Date.now() - 86400000 * 40,
    },
  ],
  tx: {
    'preview-platinum': [
      { id: 't1', merchant: 'App Store', amountUsd: '12.99', status: 'captured', when: 'Today' },
      { id: 't2', merchant: 'Uber', amountUsd: '18.40', status: 'captured', when: 'Yesterday' },
      { id: 't3', merchant: 'AWS', amountUsd: '42.00', status: 'captured', when: 'Mon' },
    ],
    'preview-world': [
      { id: 't4', merchant: 'Airline hold', amountUsd: '220.00', status: 'reversed', when: '12 Aug' },
    ],
  },
});

function load(): Store {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch { /* ignore */ }
  const s = seed();
  save(s);
  return s;
}

function save(s: Store) {
  try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

export const cardPreview = {
  catalog: PREVIEW_CATALOG,
  list(): HalleyCard[] {
    return load().cards;
  },
  get(id: string): HalleyCard | undefined {
    return load().cards.find((c) => c.id === id);
  },
  issue(b: { bin?: string; type?: 'virtual' | 'physical'; loadUsd?: string }): HalleyCard {
    const s = load();
    const bin = b.bin ?? '489517';
    const spec = PREVIEW_BINS.find((x) => x.bin === bin) ?? PREVIEW_BINS[0];
    const loadUsd = Number(b.loadUsd || '0') || 0;
    const last4 = String(1000 + Math.floor(Math.random() * 9000));
    const card: HalleyCard = {
      id: 'preview-' + last4,
      accountId: 'preview',
      last4,
      bin: spec.bin,
      brand: spec.brand,
      type: b.type ?? spec.type,
      status: 'active',
      balanceUsd: loadUsd.toFixed(2),
      applePay: spec.bin === '489517' ? 'ready' : 'pending',
      googlePay: spec.bin === '489517' ? 'ready' : 'pending',
      createdAt: Date.now(),
    };
    s.cards.unshift(card);
    s.tx[card.id] = [];
    save(s);
    return card;
  },
  load(id: string, amountUsd: string): HalleyCard {
    const s = load();
    const c = s.cards.find((x) => x.id === id);
    if (!c) throw new Error('Card not found');
    c.balanceUsd = (Number(c.balanceUsd) + Number(amountUsd)).toFixed(2);
    save(s);
    return c;
  },
  unload(id: string): HalleyCard {
    const s = load();
    const c = s.cards.find((x) => x.id === id);
    if (!c) throw new Error('Card not found');
    c.balanceUsd = '0.00';
    save(s);
    return c;
  },
  freeze(id: string, frozen: boolean): HalleyCard {
    const s = load();
    const c = s.cards.find((x) => x.id === id);
    if (!c) throw new Error('Card not found');
    if (c.status !== 'cancelled') c.status = frozen ? 'frozen' : 'active';
    save(s);
    return c;
  },
  pan(id: string): HalleyCardPan {
    const c = load().cards.find((x) => x.id === id);
    if (!c) throw new Error('Card not found');
    return { pan: `${c.bin} •••• •••• ${c.last4}`, cvv: '347', expiresAt: '08 / 29', auditId: 'audit_preview' };
  },
  transactions(id: string): PreviewTx[] {
    return load().tx[id] ?? [];
  },
};
