import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AmountInput, Button, Card, Choice, ErrorText, Header, Loading, Screen } from '@halley/ui';
import { sanitizeAmountInput } from '@halley/shared';
import { api, errorMessage } from '../api';
import { useActiveAccount, useServerConfig } from '../hooks/queries';
import { cardPreview } from '../lib/cardMock';
import { flash } from '../state/ui';

export function Cards() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { active } = useActiveAccount();
  const { data: cfg } = useServerConfig();
  const live = !!cfg?.features.cards;
  const catalog = cfg?.cards ?? cardPreview.catalog;
  const virtuals = catalog.bins.filter((b) => b.type === 'virtual');
  const physical = catalog.bins.find((b) => b.type === 'physical');
  const [bin, setBin] = useState(virtuals[0]?.bin ?? '489517');
  const [loadUsd, setLoadUsd] = useState('');

  const list = useQuery({
    queryKey: ['cards', active?.id, live],
    queryFn: () => (live ? api.cards.list(active!.id) : Promise.resolve(cardPreview.list())),
    enabled: !!active,
  });

  const issue = useMutation({
    mutationFn: async () => {
      if (live) return api.cards.issue({ accountId: active!.id, bin, type: 'virtual', loadUsd: loadUsd || '0' }, crypto.randomUUID());
      return cardPreview.issue({ bin, type: 'virtual', loadUsd: loadUsd || '0' });
    },
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ['cards'] });
      void qc.invalidateQueries({ queryKey: ['balances'] });
      flash('Card ready');
      navigate(`/cards/${c.id}`);
    },
    onError: (e) => flash(errorMessage(e)),
  });

  const loadN = Number(loadUsd) || 0;
  const fee = loadN * catalog.loadFeeBps / 10_000;
  const total = Number(catalog.issueVirtualUsd) + loadN + fee;

  if (!cfg || !active) return <Loading />;

  return (
    <Screen>
      <Header onBack={() => navigate('/')} title="Card" right={active.name} />

      <div className="kicker" style={{ marginTop: 18 }}>Yours</div>
      <Card style={{ marginTop: 6 }}>
        {(list.data ?? []).length === 0 && (
          <div className="nav-row nav-row--static" style={{ height: 52, color: 'var(--mute)', fontSize: 13 }}>
            No cards yet
          </div>
        )}
        {(list.data ?? []).map((c, i, arr) => (
          <button
            key={c.id}
            type="button"
            className="nav-row"
            style={{ height: 56, borderBottom: i === arr.length - 1 ? 0 : undefined }}
            onClick={() => navigate(`/cards/${c.id}`)}
          >
            <span>
              {c.brand === 'mastercard' ? 'Mastercard' : 'Visa'} · {c.last4}
              <div style={{ fontSize: 11, color: 'var(--mute)', fontWeight: 600 }}>
                {c.status === 'frozen' ? 'Frozen' : c.status === 'cancelled' ? 'Cancelled' : 'Active'} · ${c.balanceUsd}
              </div>
            </span>
            <span className="nav-row-hint">›</span>
          </button>
        ))}
      </Card>

      <div className="kicker" style={{ marginTop: 22 }}>New virtual</div>
      <div style={{ display: 'grid', gap: 8, marginTop: 6 }}>
        {virtuals.map((b) => (
          <Choice
            key={b.bin}
            checked={bin === b.bin}
            name={b.name}
            sub={`${b.bin} · ${b.bestFor}`}
            onSelect={() => setBin(b.bin)}
          />
        ))}
      </div>

      <div style={{ marginTop: 14 }}>
        <AmountInput
          label="Initial load in USD"
          value={loadUsd}
          onChange={(v) => setLoadUsd(sanitizeAmountInput(v))}
          prefix="$"
          unit="USD"
        />
      </div>
      <div className="small" style={{ marginTop: 8 }}>
        Issue ${catalog.issueVirtualUsd}
        {loadN > 0 ? ` · load $${loadN.toFixed(2)} · ${catalog.loadFeeBps / 100}% $${fee.toFixed(2)}` : ''}
        {' · '}you pay <b>${total.toFixed(2)} USDT</b>
      </div>
      {issue.isError && <ErrorText>{errorMessage(issue.error)}</ErrorText>}
      <Button style={{ marginTop: 12 }} disabled={issue.isPending} onClick={() => issue.mutate()}>
        {issue.isPending ? 'Issuing…' : 'Issue card'}
      </Button>

      {physical && (
        <>
          <div className="kicker" style={{ marginTop: 22 }}>Physical</div>
          <Choice
            checked={false}
            disabled
            name={physical.name}
            sub={`${physical.bin} · ${physical.bestFor} · $20 shipping`}
            trailing={<span className="soon">Soon</span>}
          />
        </>
      )}
    </Screen>
  );
}
