import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { CHAINS } from '@halley/shared';
import { Button, Card, ErrorText, Header, Row, Screen } from '@halley/ui';
import { api, errorMessage, newIdempotencyKey } from '../api';
import { useActiveAccount, useMoney, usePortfolio, useRefreshMoney } from '../hooks/queries';
import { useDrafts } from '../state/drafts';

export function SendConfirm() {
  const navigate = useNavigate();
  const { active } = useActiveAccount();
  const p = usePortfolio(active?.id);
  const { money } = useMoney();
  const draft = useDrafts((s) => s.send);
  const setDrafts = useDrafts((s) => s.set);
  const refresh = useRefreshMoney();
  // One key per confirm screen: a double tap or a retry can never send twice (§3.10).
  const key = useRef(newIdempotencyKey());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (!draft.fromAddress || !draft.to || !active) return <Navigate to="/send" replace />;
  const net = CHAINS[draft.net];
  const price = p.allTokens.find((t) => t.sym === draft.sym)?.price ?? 0;

  async function confirm() {
    if (busy || !active) return;
    setBusy(true);
    try {
      const w = await api.withdrawals.create(
        { accountId: active.id, asset: draft.sym, chain: draft.net, toAddress: draft.to, amount: draft.amt },
        key.current,
      );
      refresh();
      // Larger transfers wait for a Halley operator before they are broadcast.
      const held = w.status === 'REQUESTED';
      setDrafts({
        done: {
          title: held ? 'Pending review' : 'Sent', addr: w.fromAddress,
          sub: held
            ? `${draft.amt} ${draft.sym} is reserved and will be sent via ${net.name} ${w.etaText}. You can follow it under Activity.`
            : `${draft.amt} ${draft.sym} is on its way via ${net.name}. Usually arrives in ${w.etaText}.`,
        },
      });
      navigate('/send/done', { replace: true });
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header onBack={() => navigate('/send')} title="Confirm" />
      <div style={{ textAlign: 'center', marginTop: 28 }}>
        <div style={{ font: '800 36px/1 var(--font)', letterSpacing: '-.03em', wordBreak: 'break-all' }}>
          {draft.amt} <span style={{ fontSize: 18, color: 'var(--mute)' }}>{draft.sym}</span>
        </div>
        <div style={{ fontSize: 13, color: 'var(--mute)', marginTop: 8 }}>≈ {money(Number(draft.amt) * price)}</div>
      </div>
      <Card style={{ marginTop: 24 }}>
        <Row label="From">{active.name}</Row>
        <Row label="To" valueStyle={{ fontSize: 12, fontWeight: 600, wordBreak: 'break-all' }}>{draft.to}</Row>
        <Row label="Network">{net.name} · {net.standard}</Row>
        <Row label="Recipient gets">{draft.amt} {draft.sym}</Row>
        <Row label="Arrives in">{draft.etaText}</Row>
      </Card>
      <div className="note" style={{ marginTop: 10 }}>
        <b>Sent from a one-time address.</b> Each transfer out of Halley leaves from a fresh address, so recipients can't
        link your payments.
        <div style={{ fontSize: 11, wordBreak: 'break-all', marginTop: 4 }}>{draft.fromAddress}</div>
      </div>
      <ErrorText>{err}</ErrorText>
      <div className="push" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8, paddingTop: 12 }}>
        <Button variant="ghost" onClick={() => navigate('/')}>Cancel</Button>
        <Button onClick={confirm} disabled={busy}>Confirm send</Button>
      </div>
    </Screen>
  );
}
