import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { fmtFiatWithCode, getFiat, parseAmountInput, toWire } from '@halley/shared';
import { Button, Card, ErrorText, Header, Loading, Screen } from '@halley/ui';
import { api, errorMessage, newIdempotencyKey } from '../api';
import { useActiveAccount, useRefreshMoney } from '../hooks/queries';
import { copyText } from '../lib/clipboard';
import { ASSET_ICON } from '../lib/icons';
import { useDrafts } from '../state/drafts';
import { flash } from '../state/ui';

export function CashDeposit() {
  const navigate = useNavigate();
  const { active } = useActiveAccount();
  const draft = useDrafts((s) => s.cash);
  const setDrafts = useDrafts((s) => s.set);
  const refresh = useRefreshMoney();
  const key = useRef(newIdempotencyKey());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const cur = draft.cur;
  const amount = toWire(parseAmountInput(draft.amt), getFiat(cur).decimals);
  const amountStr = fmtFiatWithCode(cur, amount);
  const ins = useQuery({
    queryKey: ['instructions', active?.id, cur, amount],
    queryFn: () => api.cash.instructions({ accountId: active!.id, currency: cur, amount }),
    enabled: !!active && Number(amount) > 0,
  });

  if (!(Number(amount) > 0)) return <Navigate to="/cash" replace />;
  if (!active || !ins.data) return ins.isError ? <Navigate to="/cash" replace /> : <Loading />;

  const fields = [...ins.data.fields, { label: 'Reference / concepto', value: ins.data.reference }, { label: 'Amount', value: amountStr }];

  async function confirm() {
    if (busy || !active) return;
    setBusy(true);
    try {
      const res = await api.cash.deposit({ accountId: active.id, currency: cur, amount }, key.current);
      refresh();
      setDrafts({
        done: {
          title: 'Deposit pending',
          sub: `We’ll credit ${amountStr} to your ${cur} balance as soon as the transfer arrives. Reference ${res.reference}.`,
        },
      });
      navigate('/cash/done', { replace: true });
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header
        onBack={() => navigate('/cash')} title={`Deposit ${cur}`}
        right={<img src={ASSET_ICON[cur]} alt="" className="round" width={20} height={20} />}
      />
      <div style={{ color: 'var(--mute)', fontSize: 13, lineHeight: 1.5, marginTop: 12 }}>
        Send <span style={{ color: 'var(--fg)', fontWeight: 700 }}>{amountStr}</span> by {ins.data.rail} to the account below.
        Include the reference so we can match it to you.
      </div>
      <Card style={{ marginTop: 14 }}>
        {fields.map((f) => (
          <button
            key={f.label} type="button" className="row" aria-label={`Copy ${f.label}`}
            onClick={async () => (await copyText(f.value)) && flash('Copied')}
            style={{ width: '100%', border: 0, borderBottom: '1px solid var(--line)', background: 'none', color: 'var(--fg)', cursor: 'pointer', textAlign: 'left', font: 'inherit' }}
          >
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span style={{ fontSize: 11, color: 'var(--mute)' }}>{f.label}</span>
              <span style={{ fontWeight: 700, fontSize: 13, wordBreak: 'break-all' }}>{f.value}</span>
            </span>
            <span style={{ fontSize: 12, color: 'var(--mute)', flex: 'none' }}>⧉</span>
          </button>
        ))}
      </Card>
      <div className="note note--warn" style={{ marginTop: 10 }}>
        <b>Reference is required.</b> Transfers without it, or from an account not in your name, are returned.
      </div>
      <div className="small" style={{ marginTop: 10 }}>{ins.data.timing}. You'll see it under Activity as Pending until it clears.</div>
      <ErrorText>{err}</ErrorText>
      <Button className="push" onClick={confirm} disabled={busy}>I've made the transfer</Button>
    </Screen>
  );
}
