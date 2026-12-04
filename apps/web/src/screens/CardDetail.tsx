import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AmountInput, Button, Card, Header, Loading, Screen } from '@halley/ui';
import { sanitizeAmountInput } from '@halley/shared';
import { api, errorMessage } from '../api';
import { useServerConfig } from '../hooks/queries';
import { cardPreview, type PreviewTx } from '../lib/cardMock';
import { copyText } from '../lib/clipboard';
import { flash } from '../state/ui';

export function CardDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: cfg } = useServerConfig();
  const live = !!cfg?.features.cards;
  const [amt, setAmt] = useState('');
  const [pan, setPan] = useState<{ pan: string; cvv: string; expiresAt: string } | null>(null);

  const card = useQuery({
    queryKey: ['card', id, live],
    queryFn: async () => {
      if (live) return api.cards.get(id!);
      const c = cardPreview.get(id!);
      if (!c) throw new Error('Card not found');
      return c;
    },
    enabled: !!id,
  });
  const tx = useQuery({
    queryKey: ['card-tx', id, live],
    queryFn: async () => {
      if (live) return api.cards.transactions(id!) as Promise<PreviewTx[]>;
      return cardPreview.transactions(id!);
    },
    enabled: !!id,
  });

  const bust = () => {
    void qc.invalidateQueries({ queryKey: ['card', id] });
    void qc.invalidateQueries({ queryKey: ['cards'] });
    void qc.invalidateQueries({ queryKey: ['balances'] });
    void qc.invalidateQueries({ queryKey: ['card-tx', id] });
  };

  const load = useMutation({
    mutationFn: async () => {
      if (live) await api.cards.load(id!, amt, crypto.randomUUID());
      else cardPreview.load(id!, amt);
    },
    onSuccess: () => { flash('Loaded'); setAmt(''); bust(); },
    onError: (e) => flash(errorMessage(e)),
  });
  const unload = useMutation({
    mutationFn: async () => {
      if (live) await api.cards.unload(id!, undefined, crypto.randomUUID());
      else cardPreview.unload(id!);
    },
    onSuccess: () => { flash('Back in your wallet'); bust(); },
    onError: (e) => flash(errorMessage(e)),
  });
  const freeze = useMutation({
    mutationFn: async () => {
      const frozen = card.data?.status !== 'frozen';
      if (live) {
        if (frozen) await api.cards.freeze(id!, crypto.randomUUID());
        else await api.cards.unfreeze(id!, crypto.randomUUID());
      } else {
        cardPreview.freeze(id!, frozen);
      }
    },
    onSuccess: () => { flash('Updated'); bust(); },
    onError: (e) => flash(errorMessage(e)),
  });
  const reveal = useMutation({
    mutationFn: async () => (live ? api.cards.pan(id!) : cardPreview.pan(id!)),
    onSuccess: (p) => setPan({ pan: p.pan, cvv: p.cvv, expiresAt: p.expiresAt }),
    onError: (e) => flash(errorMessage(e)),
  });

  if (!id || card.isLoading || !cfg) return <Loading />;
  const c = card.data;
  if (!c) {
    return (
      <Screen>
        <Header onBack={() => navigate('/cards')} title="Card" />
        <div className="small" style={{ marginTop: 18 }}>That card isn’t here.</div>
      </Screen>
    );
  }

  const frozen = c.status === 'frozen';
  const brand = c.brand === 'mastercard' ? 'Mastercard' : 'Visa';

  return (
    <Screen>
      <Header onBack={() => navigate('/cards')} title={`${brand} ${c.last4}`} />

      <div className="kicker" style={{ marginTop: 18 }}>Balance</div>
      <div style={{ font: '800 34px/1 var(--font)', letterSpacing: '-.03em', marginTop: 4 }}>${c.balanceUsd}</div>
      <div className="small" style={{ marginTop: 6 }}>
        {c.type === 'physical' ? 'Physical' : 'Virtual'} · {frozen ? 'Frozen' : c.status === 'cancelled' ? 'Cancelled' : 'Active'}
        {c.applePay === 'ready' ? ' · Apple Pay' : ''}
        {c.googlePay === 'ready' ? ' · Google Pay' : ''}
      </div>

      {pan && (
        <Card style={{ marginTop: 14 }}>
          <div className="nav-row nav-row--static" style={{ height: 'auto', padding: '12px 14px', display: 'block' }}>
            <div className="kicker">Number</div>
            <div style={{ font: '700 15px var(--font)', marginTop: 4 }}>{pan.pan}</div>
            <div className="small" style={{ marginTop: 8 }}>CVV {pan.cvv} · Exp {pan.expiresAt}</div>
            <div className="small" style={{ marginTop: 8 }}>Shown once. Halley does not store this.</div>
          </div>
          <button
            type="button" className="nav-row"
            onClick={async () => { if (await copyText(pan.pan.replace(/\s/g, ''))) flash('Copied'); }}
          >
            <span>Copy number</span>
            <span className="nav-row-hint">›</span>
          </button>
        </Card>
      )}

      <div style={{ marginTop: 18 }}>
        <AmountInput
          label="Load in USD"
          value={amt}
          onChange={(v) => setAmt(sanitizeAmountInput(v))}
          prefix="$"
          unit="USD"
        />
      </div>
      <div className="small" style={{ marginTop: 8 }}>2% rail on loads, paid in USDT from this account.</div>
      <Button
        style={{ marginTop: 12 }}
        disabled={load.isPending || frozen || c.status === 'cancelled' || !(Number(amt) > 0)}
        onClick={() => load.mutate()}
      >
        {load.isPending ? 'Loading…' : 'Load'}
      </Button>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
        <Button variant="ghost" disabled={unload.isPending || Number(c.balanceUsd) <= 0} onClick={() => unload.mutate()}>
          Unload
        </Button>
        <Button variant="ghost" disabled={freeze.isPending || c.status === 'cancelled'} onClick={() => freeze.mutate()}>
          {frozen ? 'Unfreeze' : 'Freeze'}
        </Button>
      </div>
      <Button variant="ghost" style={{ marginTop: 8 }} disabled={reveal.isPending} onClick={() => reveal.mutate()}>
        {reveal.isPending ? '…' : 'Show number'}
      </Button>

      <div className="kicker" style={{ marginTop: 22 }}>Activity</div>
      <Card style={{ marginTop: 6 }}>
        {(tx.data ?? []).length === 0 && (
          <div className="nav-row nav-row--static" style={{ color: 'var(--mute)', fontSize: 13 }}>Nothing yet</div>
        )}
        {(tx.data ?? []).map((t, i, arr) => {
          const row = t as PreviewTx;
          return (
            <div
              key={row.id ?? String(i)}
              className="nav-row nav-row--static"
              style={{ height: 52, borderBottom: i === arr.length - 1 ? 0 : undefined }}
            >
              <span>
                {row.merchant}
                <div style={{ fontSize: 11, color: 'var(--mute)', fontWeight: 600 }}>{row.when} · {row.status}</div>
              </span>
              <span style={{ fontWeight: 700 }}>${row.amountUsd}</span>
            </div>
          );
        })}
      </Card>
    </Screen>
  );
}
